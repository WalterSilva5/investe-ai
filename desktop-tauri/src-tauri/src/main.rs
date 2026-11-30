#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

// wsi-invest-ai — shell Tauri v2 + sidecar NestJS.
//
// A UI Angular é servida pelo backend NestJS LITE (back/dist-lite) na mesma
// origem (http://127.0.0.1:9780). O Tauri só orquestra janela, instância única
// e o ciclo de vida do sidecar; o banco fica no diretório do usuário.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{Manager, RunEvent, WebviewUrl, WebviewWindowBuilder};

const PORT: u16 = 9780;

struct SidecarState(Mutex<Option<Child>>);

struct AppDirs {
    db: PathBuf,
    ui: PathBuf,
    log: PathBuf,
    sidecar_bin: Option<PathBuf>,
    sidecar_js: Option<PathBuf>,
    sidecar_cwd: Option<PathBuf>,
    node: PathBuf,
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }))
        .setup(|app| {
            let dirs = AppDirs::resolve(app)?;
            let child = start_sidecar(&dirs)?;
            app.manage(SidecarState(Mutex::new(Some(child))));

            let url = format!("http://127.0.0.1:{PORT}");
            let parsed = url
                .parse()
                .map_err(|error| io::Error::new(io::ErrorKind::Other, format!("URL inválida: {error}")))?;
            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(parsed))
                .title("wsi-invest-ai")
                .inner_size(1400.0, 900.0)
                .min_inner_size(1000.0, 680.0)
                .build()?;
            window.show()?;

            #[cfg(feature = "tray")]
            {
                if let Err(error) = setup_tray(app.handle()) {
                    eprintln!("tray indisponível ({error}); continuando sem tray");
                }
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("falha ao construir a janela do wsi-invest-ai")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                if let Some(state) = app.try_state::<SidecarState>() {
                    if let Some(mut child) = state.0.lock().unwrap().take() {
                        let _ = child.kill();
                        let _ = child.wait();
                    }
                }
            }
        });
}

impl AppDirs {
    fn resolve(app: &tauri::App) -> Result<Self, Box<dyn std::error::Error>> {
        let config = app.path().config_dir()?.join("wsi-invest-ai");
        fs::create_dir_all(&config)?;

        let db = config.join("wsi-invest-ai.db");
        let log = config.join("tauri-sidecar.log");
        let resource = app.path().resource_dir().ok();
        let repo = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("..")
            .join("..")
            .canonicalize()
            .unwrap_or_else(|_| {
                PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                    .join("..")
                    .join("..")
            });

        let repo_ui = repo.join("front/dist/front/browser");
        let ui = if cfg!(debug_assertions) && repo_ui.join("index.html").exists() {
            repo_ui
        } else {
            pick(resource.as_ref().map(|r| r.join("ui")), repo_ui)
        };
        let template = pick(
            resource.as_ref().map(|r| r.join("template.db")),
            repo.join("back/prisma/template.db"),
        );

        if !db.exists() {
            if template.exists() {
                fs::copy(&template, &db)?;
            } else {
                eprintln!(
                    "template.db não encontrado; o banco pode falhar em {}",
                    db.display()
                );
            }
        }

        let sidecar_bin = resource
            .as_ref()
            .map(|r| r.join("sidecar/wsi-invest-ai-server"))
            .filter(|path| path.exists());
        // Em debug preferimos o repo (build local); no pacote, os resources mandam.
        let repo_lite = repo.join("back/dist-lite");
        let sidecar_js = if cfg!(debug_assertions) {
            lite_entry(&repo_lite).or_else(|| {
                resource
                    .as_ref()
                    .map(|r| r.join("sidecar/back/dist-lite"))
                    .and_then(|dir| lite_entry(&dir))
            })
        } else {
            resource
                .as_ref()
                .map(|r| r.join("sidecar/back/dist-lite"))
                .and_then(|dir| lite_entry(&dir))
                .or_else(|| lite_entry(&repo_lite))
        };
        let sidecar_cwd = sidecar_js
            .as_ref()
            .and_then(|path| path.parent())
            .and_then(|path| path.parent())
            .map(Path::to_path_buf);
        let node = resolve_node(resource.as_ref());

        Ok(Self {
            db,
            ui,
            log,
            sidecar_bin,
            sidecar_js,
            sidecar_cwd,
            node,
        })
    }
}

fn pick(primary: Option<PathBuf>, fallback: PathBuf) -> PathBuf {
    primary.filter(|path| path.exists()).unwrap_or(fallback)
}

/// Entrada do backend lite dentro de um diretório dist-lite: prefere
/// main-lite.js e aceita main.js (renomeado pelo build), se existir.
fn lite_entry(dir: &Path) -> Option<PathBuf> {
    let named = dir.join("main-lite.js");
    if named.exists() {
        return Some(named);
    }
    let plain = dir.join("main.js");
    if plain.exists() {
        return Some(plain);
    }
    None
}

fn show_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[cfg(feature = "tray")]
fn setup_tray(app: &tauri::AppHandle) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem};
    use tauri::tray::TrayIconBuilder;

    let show = MenuItem::with_id(app, "show", "Mostrar", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Sair", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &quit])?;

    let mut builder = TrayIconBuilder::with_id("wsi-invest-ai-tray")
        .tooltip("wsi-invest-ai")
        .menu(&menu);
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_main_window(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .build(app)?;
    Ok(())
}

fn resolve_node(resource: Option<&PathBuf>) -> PathBuf {
    if let Ok(value) = std::env::var("WSI_INVEST_AI_NODE") {
        if !value.trim().is_empty() {
            return PathBuf::from(value);
        }
    }
    if let Some(resource) = resource {
        let bundled = resource.join("sidecar/node");
        if bundled.exists() {
            return bundled;
        }
    }
    PathBuf::from(if cfg!(windows) { "node.exe" } else { "node" })
}

fn start_sidecar(dirs: &AppDirs) -> Result<Child, Box<dyn std::error::Error>> {
    let mut command = if let Some(binary) = &dirs.sidecar_bin {
        Command::new(binary)
    } else {
        let script = dirs.sidecar_js.as_ref().ok_or_else(|| {
            io::Error::new(
                io::ErrorKind::NotFound,
                "backend lite não encontrado (back/dist-lite/main-lite.js). \
                 Rode ./scripts/build-tauri.sh",
            )
        })?;
        let mut cmd = Command::new(&dirs.node);
        cmd.arg(script);
        if let Some(cwd) = &dirs.sidecar_cwd {
            cmd.current_dir(cwd);
        }
        cmd
    };

    let log = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&dirs.log)?;
    command
        .env("PORT", PORT.to_string())
        .env("DATABASE_URL", format!("file:{}", dirs.db.display()))
        .env("UI_DIR", &dirs.ui)
        .env("AUTH_ENABLED", "false")
        .env("ENABLE_CRON", "true")
        .stdout(Stdio::from(log.try_clone()?))
        .stderr(Stdio::from(log));

    let child = command.spawn()?;
    if !wait_healthy(Duration::from_secs(60)) {
        return Err(io::Error::new(
            io::ErrorKind::TimedOut,
            format!("sidecar não respondeu em http://127.0.0.1:{PORT}/api/health"),
        )
        .into());
    }
    Ok(child)
}

fn wait_healthy(timeout: Duration) -> bool {
    let started = Instant::now();
    while started.elapsed() < timeout {
        if let Ok(response) = ureq::get(&format!("http://127.0.0.1:{PORT}/api/health"))
            .timeout(Duration::from_secs(2))
            .call()
        {
            if response.status() == 200 {
                return true;
            }
        }
        std::thread::sleep(Duration::from_millis(400));
    }
    false
}

import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  constructor() {
    // Tema desk (dark) é o padrão; o claro continua no toggle do shell.
    const theme = localStorage.getItem('wsi.theme') || 'dark';
    document.documentElement.classList.toggle('app-dark', theme !== 'light');
  }
}

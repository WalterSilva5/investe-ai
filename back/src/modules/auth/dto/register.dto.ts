import { Equals, IsBoolean, IsEmail, IsOptional, IsString, MinLength } from 'class-validator';

export class RegisterDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  password: string;

  @IsOptional()
  @IsString()
  name?: string;

  /** Aceite obrigatório dos Termos de Uso + Política de Privacidade (beta fechado). */
  @IsBoolean()
  @Equals(true, { message: 'É preciso aceitar os Termos de Uso e a Política de Privacidade.' })
  acceptTerms: boolean;

  @IsOptional()
  @IsString()
  termsVersion?: string;
}

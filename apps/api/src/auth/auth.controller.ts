import { Body, Controller, Get, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { LoginRequest, type LoginResponse, type SessionResponse } from "@study/shared";
import { Public } from "./auth.guard.js";
import { AuthService } from "./auth.service.js";

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post("login")
  @HttpCode(HttpStatus.OK)
  login(@Body({ schema: LoginRequest }) body: LoginRequest): Promise<LoginResponse> {
    return this.auth.login(body.password);
  }

  @Get("session")
  session(): SessionResponse {
    return { authRequired: this.auth.enabled };
  }
}

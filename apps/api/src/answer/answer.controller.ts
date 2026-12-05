import { Body, Controller, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { AskRequest, type AskResponse } from "@study/shared";
import { AnswerService } from "./answer.service.js";

@Controller("kb/:id/ask")
export class AnswerController {
  constructor(private readonly answers: AnswerService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  ask(@Param("id") id: string, @Body({ schema: AskRequest }) body: AskRequest): Promise<AskResponse> {
    return this.answers.ask(id, body.question);
  }
}

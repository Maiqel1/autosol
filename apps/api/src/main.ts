import { ConsoleLogger, StandardSchemaValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";
import type { Env } from "./env.js";

const app = await NestFactory.create(AppModule, { bufferLogs: true });
const config = app.get<ConfigService<Env, true>>(ConfigService);
app.useLogger(new ConsoleLogger({ json: config.get("LOG_FORMAT", { infer: true }) === "json" }));

app.enableShutdownHooks();
app.enableCors({ origin: config.get("WEB_URL", { infer: true }) });
app.useGlobalPipes(new StandardSchemaValidationPipe());

await app.listen(config.get("PORT", { infer: true }) ?? config.get("API_PORT", { infer: true }));

import { Global, Module } from "@nestjs/common";
import { PipelineQueue } from "./pipeline.queue.js";

@Global()
@Module({
  providers: [PipelineQueue],
  exports: [PipelineQueue],
})
export class QueueModule {}

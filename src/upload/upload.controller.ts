import {
  BadRequestException,
  Body,
  Controller,
  Post,
  Query,
  Req,
  SerializeOptions,
  StandardSchemaSerializerInterceptor,
  UseInterceptors,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import {
  chunkUploadResponseSchema,
  mergeChunksSchema,
  mergeResponseSchema,
  uploadChunkQuerySchema,
  uploadResponseSchema,
  type MergeChunksDto,
  type UploadChunkQuery,
} from './upload.schemas.js';
import { UploadService } from './upload.service.js';

@ApiTags('Upload')
@ApiBearerAuth()
@UseInterceptors(StandardSchemaSerializerInterceptor)
@Controller('upload')
export class UploadController {
  constructor(private readonly uploadService: UploadService) {}

  @Post('file')
  @Can.Anyone()
  @SerializeOptions({ schema: uploadResponseSchema })
  @ApiOperation({ summary: 'Upload a single file via Fastify multipart stream' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiCreatedResponse({ standardSchema: uploadResponseSchema })
  async uploadFile(@Req() request: FastifyRequest) {
    if (!request.isMultipart()) {
      throw new BadRequestException('Request must be multipart/form-data');
    }
    const part = await request.file();
    if (!part) {
      throw new BadRequestException('File field is required');
    }
    return this.uploadService.saveSingleFile(part);
  }

  @Post('chunk')
  @Can.Anyone()
  @SerializeOptions({ schema: chunkUploadResponseSchema })
  @ApiOperation({ summary: 'Upload a file chunk for resumable/large uploads' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiCreatedResponse({ standardSchema: chunkUploadResponseSchema })
  async uploadChunk(
    @Req() request: FastifyRequest,
    @Query({ schema: uploadChunkQuerySchema }) query: UploadChunkQuery,
  ) {
    if (!request.isMultipart()) {
      throw new BadRequestException('Request must be multipart/form-data');
    }
    const part = await request.file();
    if (!part) {
      throw new BadRequestException('Chunk file field is required');
    }
    return this.uploadService.saveChunk(part, query.hash, query.index);
  }

  @Post('merge')
  @Can.Anyone()
  @SerializeOptions({ schema: mergeResponseSchema })
  @ApiOperation({ summary: 'Merge previously uploaded chunks into a final file' })
  @ApiCreatedResponse({ standardSchema: mergeResponseSchema })
  mergeChunks(@Body({ schema: mergeChunksSchema }) dto: MergeChunksDto) {
    return this.uploadService.mergeChunks(dto.hash, dto.filename);
  }
}

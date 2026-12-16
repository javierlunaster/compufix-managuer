import { IsInt, IsNotEmpty, IsOptional, IsString } from "class-validator";

export class CreateDeviceDto {
  @IsInt()
  customerId: number;

  @IsInt()
  deviceTypeId: number;

  @IsOptional()
  @IsInt()
  brandId?: number;

  @IsOptional()
  @IsString()
  model?: string;

  @IsOptional()
  @IsString()
  serialNumber?: string;

  @IsOptional()
  @IsString()
  boardModel?: string;

  @IsOptional()
  @IsString()
  cpu?: string;

  @IsOptional()
  @IsString()
  ram?: string;

  @IsOptional()
  @IsString()
  disk?: string;

  @IsOptional()
  @IsString()
  operatingSystem?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  // Para clientes empresa: quién usa este equipo dentro de la compañía —
  // ver comentario en schema.prisma (Device.contactName).
  @IsOptional()
  @IsString()
  contactName?: string;
}

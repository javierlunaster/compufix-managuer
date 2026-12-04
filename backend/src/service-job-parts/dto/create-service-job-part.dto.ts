import { IsInt, Min } from "class-validator";

export class CreateServiceJobPartDto {
  @IsInt()
  productId: number;

  @IsInt()
  @Min(1)
  quantity: number;
}

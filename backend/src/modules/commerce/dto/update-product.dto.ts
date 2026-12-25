import { PartialType, PickType } from '@nestjs/swagger';
import { CreateProductDto } from './create-product.dto';

/** Brief §5 "Update product metadata" — never `productType`/`sellerType`/`sellerAcademyId`/`subscriptionPlanId`/`examinationId`, which define what the product *is*, not its metadata; changing those is "create a new product," not "update this one." */
export class UpdateProductDto extends PartialType(
  PickType(CreateProductDto, [
    'name',
    'description',
    'priceAmount',
    'priceCurrency',
    'taxConfigRef',
    'allowedBuyerTypes',
    'attemptCredits',
  ] as const),
) {}

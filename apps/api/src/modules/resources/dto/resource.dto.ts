import {
  CATEGORIES,
  RESOURCE_KINDS,
  RESOURCE_LIMITS,
  RESOURCE_STATUSES,
  type Category,
  type ResourceKind,
  type ResourceStatus,
} from '@sirat/shared';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

const oneLine = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;
const trimmed = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;
/** The description keeps its line breaks; an empty one is no description (null). */
const descriptionOf = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  const text = value.trim();
  return text === '' ? null : text;
};

/** Absent: unchanged. Sent: validated. */
const Sent = () => ValidateIf((_object: object, value: unknown) => value !== undefined);

export class ResourcePageQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize?: number;
}

export class AdminResourceQueryDto extends ResourcePageQueryDto {
  @IsOptional()
  @IsIn(RESOURCE_STATUSES)
  status?: ResourceStatus;
}

export class CreateResourceDto {
  @Transform(oneLine)
  @IsString()
  @Length(RESOURCE_LIMITS.title.min, RESOURCE_LIMITS.title.max)
  title!: string;

  /** Absent or empty: none. */
  @IsOptional()
  @Transform(descriptionOf)
  @IsString()
  @MaxLength(RESOURCE_LIMITS.description.max)
  description?: string | null;

  /** Checked again by the service (isAllowedResourceUrl: https, a real host, no credentials). */
  @Transform(trimmed)
  @IsString()
  @Length(1, RESOURCE_LIMITS.url.max)
  url!: string;

  @IsIn(RESOURCE_KINDS)
  kind!: ResourceKind;

  @ValidateIf((_o: object, v: unknown) => v !== null)
  @IsIn(CATEGORIES)
  category!: Category | null;

  @IsOptional()
  @IsInt()
  @Min(RESOURCE_LIMITS.position.min)
  @Max(RESOURCE_LIMITS.position.max)
  position?: number;
}

export class UpdateResourceDto {
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;

  @Sent()
  @Transform(oneLine)
  @IsString()
  @Length(RESOURCE_LIMITS.title.min, RESOURCE_LIMITS.title.max)
  title?: string;

  @IsOptional() // null (or empty) is a real value here: no description
  @Transform(descriptionOf)
  @IsString()
  @MaxLength(RESOURCE_LIMITS.description.max)
  description?: string | null;

  @Sent()
  @Transform(trimmed)
  @IsString()
  @Length(1, RESOURCE_LIMITS.url.max)
  url?: string;

  @Sent()
  @IsIn(RESOURCE_KINDS)
  kind?: ResourceKind;

  @IsOptional() // null is a real value here: everyone
  @IsIn(CATEGORIES)
  category?: Category | null;

  @Sent()
  @IsInt()
  @Min(RESOURCE_LIMITS.position.min)
  @Max(RESOURCE_LIMITS.position.max)
  position?: number;
}

export class ResourceStateDto {
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;
}

import { ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { UpdateProfileDto } from '../../src/modules/identity/dto/update-profile.dto';

describe('UpdateProfileDto', () => {
  // The options main.ts uses.
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
  });
  const parse = (value: unknown) =>
    pipe.transform(value, { type: 'body', metatype: UpdateProfileDto });

  it.each([
    [{ firstName: "  Zoë-Anne O'Neil " }, { firstName: "Zoë-Anne O'Neil" }],
    [{ lastName: 'রহমান' }, { lastName: 'রহমান' }],
    [
      { displayName: null, profileImageUrl: null },
      { displayName: null, profileImageUrl: null },
    ],
    [
      { profileImageUrl: 'https://x.example/a.png' },
      { profileImageUrl: 'https://x.example/a.png' },
    ],
  ])('accepts %j', async (input, expected) => {
    expect(await parse(input)).toEqual(expected);
  });

  it.each([
    { firstName: '   ' },
    { firstName: null },
    { firstName: '<script>' },
    { lastName: 'a'.repeat(101) },
    { profileImageUrl: 'javascript:alert(1)' },
    { profileImageUrl: 'ftp://x.example/a.png' },
    { email: 'new@example.com' },
    { status: 'active' },
    { authProviderId: 'someone-else' },
    { registrationType: 'candidate' },
    { deletedAt: null },
    { userRoles: [] },
  ])('refuses %j', async (input) => {
    await expect(parse(input)).rejects.toMatchObject({ status: 400 });
  });
});

/** Express types a route param as `string | string[] | undefined` because a wildcard segment can repeat; every route here declares `:academyId`/`:corporateId` as a single segment, so a real request never produces an array — this just satisfies the type checker without widening every caller's own type. */
export function tenantParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

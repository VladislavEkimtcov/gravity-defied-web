function toBigInt(value: bigint | number): bigint {
  if (typeof value === 'bigint') {
    return value
  }

  return BigInt(Math.trunc(value))
}

export const INT_MAX = 2147483647
export const INT_MIN = -2147483648

export function toInt(value: bigint | number): number {
  return Number(BigInt.asIntN(32, toBigInt(value)))
}

export function abs(value: number): number {
  return value < 0 ? -value : value
}

export function truncDiv(a: number, b: number): number {
  return toInt(toBigInt(a) / toBigInt(b))
}

/** Reference implementation (BigInt), kept for the bit-exactness tests. */
export function multiplyF16Ref(a: number, b: number): number {
  return toInt((toBigInt(a) * toBigInt(b)) >> 16n)
}

/**
 * ((a * b) >> 16) wrapped to int32. For int32 inputs both partial products stay below 2^53
 * and ToInt32 wraps like BigInt.asIntN(32), so the fast path is bit-identical to the
 * reference (multi.md §4.7; see server/fixedpoint.test.ts). Other inputs (un-wrapped sums
 * the port sometimes passes in) take the reference path.
 */
export function multiplyF16(a: number, b: number): number {
  if ((a | 0) === a && (b | 0) === b) {
    return ((a >> 16) * b + Math.floor(((a & 0xffff) * b) / 65536)) | 0
  }
  return multiplyF16Ref(a, b)
}

export function divideF16(a: number, b: number): number {
  return toInt(((toBigInt(a) << 32n) / toBigInt(b)) >> 16n)
}

export function roundfToInt(value: number): number {
  const rounded = Math.round(Math.abs(value))
  return value < 0 ? -rounded : rounded
}

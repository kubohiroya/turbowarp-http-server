/**
 * Scratch's operators and casts for the generated server. The compiler copies this file into the
 * generated core, so it imports nothing. `tests/scratch-operators.test.ts` compares it with a Scratch VM.
 */
export function scratchOperator(operator: string, inputs: readonly unknown[]): string | number | boolean {
  const [a, b] = inputs;
  if (operator === 'add') return castNumber(a) + castNumber(b);
  if (operator === 'subtract') return castNumber(a) - castNumber(b);
  if (operator === 'multiply') return castNumber(a) * castNumber(b);
  if (operator === 'divide') return castNumber(a) / castNumber(b);
  if (operator === 'mod') {
    const divisor = castNumber(b);
    const rest = castNumber(a) % divisor;
    return rest / divisor < 0 ? rest + divisor : rest;
  }
  if (operator === 'round') return Math.round(castNumber(a));
  if (operator === 'random') return randomBetween(a, b);
  if (operator === 'less') return compareValues(a, b) < 0;
  if (operator === 'equal') return compareValues(a, b) === 0;
  if (operator === 'greater') return compareValues(a, b) > 0;
  if (operator === 'and') return castBoolean(a) && castBoolean(b);
  if (operator === 'or') return castBoolean(a) || castBoolean(b);
  if (operator === 'not') return !castBoolean(a);
  if (operator === 'to-boolean') return castBoolean(a);
  if (operator === 'letter-of') return castNumber(a) < 1 ? '' : String(b).charAt(castNumber(a) - 1);
  if (operator === 'text-length') return String(a).length;
  if (operator === 'text-contains') return String(a).toLowerCase().includes(String(b).toLowerCase());
  if (operator === 'days-since-2000') return (Date.now() - Date.UTC(2000, 0, 1)) / 86_400_000;
  if (operator.startsWith('current-')) return datePart(operator.slice('current-'.length), new Date());
  return mathFunction(operator, castNumber(a));
}

function castNumber(value: unknown): number {
  const number = Number(value);
  return Number.isNaN(number) ? 0 : number;
}

function castBoolean(value: unknown): boolean {
  if (typeof value === 'string') return value !== '' && value !== '0' && value.toLowerCase() !== 'false';
  return Boolean(value);
}

/** Negative, zero or positive. Two numbers compare as numbers, anything else as text without case. */
function compareValues(a: unknown, b: unknown): number {
  const left = isBlank(a) ? Number.NaN : Number(a);
  const right = isBlank(b) ? Number.NaN : Number(b);
  if (Number.isNaN(left) || Number.isNaN(right)) {
    const leftText = String(a).toLowerCase();
    const rightText = String(b).toLowerCase();
    return leftText < rightText ? -1 : leftText > rightText ? 1 : 0;
  }
  // Infinity minus itself is not a number.
  return left === right ? 0 : left - right;
}

function isBlank(value: unknown): boolean {
  return typeof value === 'string' && value.trim() === '';
}

function randomBetween(a: unknown, b: unknown): number {
  const [from, to] = [castNumber(a), castNumber(b)];
  const [low, high] = from <= to ? [from, to] : [to, from];
  if (low === high) return low;
  if (looksWhole(a) && looksWhole(b)) return low + Math.floor(Math.random() * (high + 1 - low));
  return Math.random() * (high - low) + low;
}

/** Text is whole unless it has a decimal point, so that 1.0 asks for fractions. */
function looksWhole(value: unknown): boolean {
  if (typeof value === 'string') return !value.includes('.');
  return typeof value !== 'number' || Number.isNaN(value) || Number.isInteger(value);
}

/** The time zone is that of the server, which is UTC on Cloudflare Workers. */
function datePart(part: string, now: Date): number {
  if (part === 'year') return now.getFullYear();
  if (part === 'month') return now.getMonth() + 1;
  if (part === 'date') return now.getDate();
  if (part === 'dayofweek') return now.getDay() + 1;
  if (part === 'hour') return now.getHours();
  if (part === 'minute') return now.getMinutes();
  return now.getSeconds();
}

function mathFunction(name: string, value: number): number {
  const radians = (value * Math.PI) / 180;
  if (name === 'abs') return Math.abs(value);
  if (name === 'floor') return Math.floor(value);
  if (name === 'ceiling') return Math.ceil(value);
  if (name === 'sqrt') return Math.sqrt(value);
  if (name === 'sin') return tenDigits(Math.sin(radians));
  if (name === 'cos') return tenDigits(Math.cos(radians));
  if (name === 'tan') {
    const angle = value % 360;
    if (angle === 90 || angle === -270) return Number.POSITIVE_INFINITY;
    if (angle === -90 || angle === 270) return Number.NEGATIVE_INFINITY;
    return tenDigits(Math.tan((Math.PI * angle) / 180));
  }
  if (name === 'asin') return (Math.asin(value) * 180) / Math.PI;
  if (name === 'acos') return (Math.acos(value) * 180) / Math.PI;
  if (name === 'atan') return (Math.atan(value) * 180) / Math.PI;
  if (name === 'ln') return Math.log(value);
  if (name === 'log') return Math.log(value) / Math.LN10;
  if (name === 'exp') return Math.exp(value);
  if (name === 'power-of-10') return Math.pow(10, value);
  return 0;
}

function tenDigits(value: number): number {
  return Number.parseFloat(value.toFixed(10));
}

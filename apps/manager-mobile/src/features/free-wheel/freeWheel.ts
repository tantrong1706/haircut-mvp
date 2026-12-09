export const FREE_WHEEL_MAX_OPTIONS = 16;
export const FREE_WHEEL_MAX_LABEL_LENGTH = 60;
export const FREE_WHEEL_SPIN_MS = 1600;

export function validateWheelOptions(input: string) {
  const options = input
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/\s+/g, " ").normalize("NFC"))
    .filter(Boolean);

  if (options.length < 2 || options.length > FREE_WHEEL_MAX_OPTIONS) {
    return {
      error: `Nhập từ 2 đến ${FREE_WHEEL_MAX_OPTIONS} lựa chọn, mỗi dòng một mục.`,
    } as const;
  }
  if (options.some((option) => option.length > FREE_WHEEL_MAX_LABEL_LENGTH)) {
    return { error: `Mỗi lựa chọn tối đa ${FREE_WHEEL_MAX_LABEL_LENGTH} ký tự.` } as const;
  }
  if (new Set(options.map((option) => option.toLocaleLowerCase("vi"))).size !== options.length) {
    return { error: "Các lựa chọn phải khác nhau để mỗi mục có cùng cơ hội." } as const;
  }
  return { options } as const;
}

export function freeWheelStorageKey(salonId: string, userId: string) {
  return `haircut-manager:free-wheel:v1:${JSON.stringify([salonId, userId])}`;
}

export function readWheelOptions(key: string): string[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(key) ?? "null");
    if (
      !Array.isArray(value) ||
      value.length > FREE_WHEEL_MAX_OPTIONS ||
      !value.every((entry) => typeof entry === "string" && !/[\r\n]/.test(entry))
    ) {
      return [];
    }
    const parsed = validateWheelOptions(value.join("\n"));
    return parsed.options ?? [];
  } catch {
    return [];
  }
}

export function saveWheelOptions(key: string, options: string[]): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(options));
    return true;
  } catch {
    return false;
  }
}

const normalizeDegrees = (degrees: number) => ((degrees % 360) + 360) % 360;

export function wheelSliceCenter(index: number, count: number) {
  return ((index + 0.5) * 360) / count;
}

export function getWheelSpin(previousRotation: number, count: number, random = Math.random) {
  const index = Math.floor(random() * count);
  const target = normalizeDegrees(-wheelSliceCenter(index, count));
  return {
    index,
    rotation: previousRotation + 4 * 360 + normalizeDegrees(target - previousRotation),
  };
}

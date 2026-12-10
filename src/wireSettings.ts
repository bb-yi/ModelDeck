export const defaultWireColor = "#000000";
export const defaultWireOpacity = 0.8;
export const wireColorKey = "modeldeck.wireframeColor";

const isHexColor = (value: string | null): value is string =>
  value !== null && value.length === 7 && /^#[0-9a-f]{6}$/i.test(value);

export function readWireColor(storage: Pick<Storage, "getItem">) {
  const value = storage.getItem(wireColorKey);
  return isHexColor(value) ? value.toLowerCase() : defaultWireColor;
}

export function saveWireColor(storage: Pick<Storage, "setItem">, value: string) {
  if (isHexColor(value)) storage.setItem(wireColorKey, value.toLowerCase());
}

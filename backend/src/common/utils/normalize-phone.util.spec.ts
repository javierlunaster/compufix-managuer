import { normalizePhone } from "./normalize-phone.util";

describe("normalizePhone", () => {
  it("antepone el indicativo 57 a un celular local de 10 dígitos", () => {
    expect(normalizePhone("3001234567")).toBe("573001234567");
  });

  it("quita espacios, guiones y paréntesis", () => {
    expect(normalizePhone("300 123 4567")).toBe("573001234567");
    expect(normalizePhone("300-123-4567")).toBe("573001234567");
  });

  it("deja igual un número que ya trae el 57", () => {
    expect(normalizePhone("573001234567")).toBe("573001234567");
  });

  it("quita el + de un número que ya trae indicativo", () => {
    expect(normalizePhone("+57 300 123 4567")).toBe("573001234567");
  });

  it("no inventa un indicativo para un número que no calza con ningún patrón conocido", () => {
    expect(normalizePhone("6013456789")).toBe("6013456789");
  });

  it("null/vacío da null", () => {
    expect(normalizePhone(null)).toBeNull();
    expect(normalizePhone(undefined)).toBeNull();
    expect(normalizePhone("")).toBeNull();
    expect(normalizePhone("   ")).toBeNull();
  });
});

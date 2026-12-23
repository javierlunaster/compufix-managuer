import { Test } from "@nestjs/testing";
import { NotFoundException } from "@nestjs/common";
import { SalesService } from "./sales.service";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { InventoryMovementsService } from "../inventory/inventory-movements.service";
import { CashService } from "../cash/cash.service";

/**
 * Mismo molde que CustomersService.spec.ts — PrismaService simulado con
 * jest.fn(), sin base de datos real. `$transaction` se simula ejecutando
 * directo el callback con un `tx` falso (no hace falta una transacción de
 * verdad para probar que SalesService.cancel() llama a las piezas
 * correctas en el orden correcto).
 */
describe("SalesService.cancel", () => {
  let service: SalesService;
  let prisma: {
    sale: { findUnique: jest.Mock };
    $transaction: jest.Mock;
  };
  let audit: { log: jest.Mock };
  let movements: { applyMovement: jest.Mock };
  let cash: { reverseSaleIncomeIfStillOpen: jest.Mock };
  const tx = { sale: { update: jest.fn() } };

  beforeEach(async () => {
    prisma = {
      sale: { findUnique: jest.fn() },
      $transaction: jest.fn((cb: (tx: unknown) => unknown) => cb(tx)),
    };
    audit = { log: jest.fn() };
    movements = { applyMovement: jest.fn() };
    cash = { reverseSaleIncomeIfStillOpen: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        SalesService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: audit },
        { provide: InventoryMovementsService, useValue: movements },
        { provide: CashService, useValue: cash },
      ],
    }).compile();

    service = moduleRef.get(SalesService);
  });

  it("revierte el stock de cada ítem y el ingreso de caja, y marca la venta INACTIVE", async () => {
    const sale = {
      id: 10,
      status: "ACTIVE",
      items: [
        { productId: 1, quantity: 2 },
        { productId: 2, quantity: 1 },
      ],
      payments: [{ id: 501 }, { id: 502 }],
    };
    prisma.sale.findUnique
      .mockResolvedValueOnce(sale) // lectura inicial en cancel()
      .mockResolvedValueOnce({ ...sale, status: "INACTIVE" }); // findOne() al final

    await service.cancel(10, 99);

    // Un movimiento de reversión por cada ítem, con la cantidad original
    // (vuelve a entrar al inventario) — nunca se edita `stock` directo.
    expect(movements.applyMovement).toHaveBeenCalledTimes(2);
    expect(movements.applyMovement).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ productId: 1, quantity: 2, saleId: 10 }),
    );

    // Incluye los ids de TODOS los abonos de la venta, no solo el ingreso
    // inicial — una venta con saldo pendiente puede tener varios.
    expect(cash.reverseSaleIncomeIfStillOpen).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ saleId: 10, paymentIds: [501, 502] }),
    );

    expect(tx.sale.update).toHaveBeenCalledWith({
      where: { id: 10 },
      data: { status: "INACTIVE" },
    });

    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: "CANCEL" }));
  });

  it("no revierte inventario para un ítem ad-hoc (sin productId)", async () => {
    const sale = {
      id: 11,
      status: "ACTIVE",
      items: [
        { productId: 1, quantity: 2 },
        { productId: null, quantity: 1 }, // ítem ad-hoc, nunca tocó stock
      ],
      payments: [],
    };
    prisma.sale.findUnique
      .mockResolvedValueOnce(sale)
      .mockResolvedValueOnce({ ...sale, status: "INACTIVE" });

    await service.cancel(11, 99);

    // Solo el ítem de catálogo genera una reversión de inventario.
    expect(movements.applyMovement).toHaveBeenCalledTimes(1);
    expect(movements.applyMovement).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ productId: 1, quantity: 2, saleId: 11 }),
    );
  });

  it("rechaza anular una venta que no existe", async () => {
    prisma.sale.findUnique.mockResolvedValueOnce(null);
    await expect(service.cancel(999, 99)).rejects.toThrow(NotFoundException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rechaza anular una venta que ya estaba cancelada", async () => {
    prisma.sale.findUnique.mockResolvedValueOnce({ id: 10, status: "INACTIVE", items: [], payments: [] });
    await expect(service.cancel(10, 99)).rejects.toThrow(NotFoundException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

-- Método de pago en cada movimiento de caja, para que el arqueo de
-- cierre espere solo el efectivo.
ALTER TABLE "cash_movements" ADD COLUMN "paymentMethod" "PaymentMethod";

-- Completar los movimientos que ya existen con el método de lo que los
-- generó. Lo que no se pueda saber (movimientos manuales y de servicios
-- externos) queda en efectivo, que es como el sistema los contaba antes.
UPDATE "cash_movements" cm
   SET "paymentMethod" = p."method"
  FROM "payments" p
 WHERE cm."paymentId" = p.id;

UPDATE "cash_movements" cm
   SET "paymentMethod" = s."paymentMethod"
  FROM "sales" s
 WHERE cm."saleId" = s.id
   AND cm."paymentId" IS NULL;

UPDATE "cash_movements" cm
   SET "paymentMethod" = pu."paymentMethod"
  FROM "purchases" pu
 WHERE cm."purchaseId" = pu.id
   AND pu."paymentMethod" IS NOT NULL;

UPDATE "cash_movements"
   SET "paymentMethod" = 'CASH'
 WHERE "paymentMethod" IS NULL;

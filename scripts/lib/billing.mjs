// Validación de los datos de cobro que carga el operador (B1), compartida
// por scripts/create-business.mjs y scripts/set-plan.mjs. El criterio de
// "negocio al día" NO vive acá: está en la base (business_billing_core,
// migración 0037) — esto solo valida lo que se va a guardar.

export const PLANS = ["mensual", "vitalicio"];
export const STATUSES = ["activo", "suspendido"];

export function isValidDateKey(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

// Devuelve { error } o { values } con las columnas a guardar. Solo incluye
// lo que se pidió cambiar. `current` es la fila actual (para set-plan), así
// se valida el resultado final: un 'mensual' sin fecha de pago quedaría
// cortado desde el primer minuto.
export function buildBillingUpdate({ plan, paidUntil, status }, current = {}) {
  const values = {};
  if (plan !== undefined) {
    if (!PLANS.includes(plan)) return { error: `--plan tiene que ser ${PLANS.join(" o ")}` };
    values.plan = plan;
  }
  if (paidUntil !== undefined) {
    if (!isValidDateKey(paidUntil)) return { error: "--paid-until tiene que ser una fecha real con formato AAAA-MM-DD" };
    values.paid_until = paidUntil;
  }
  if (status !== undefined) {
    if (!STATUSES.includes(status)) return { error: `--status tiene que ser ${STATUSES.join(" o ")}` };
    values.status = status;
  }
  if (!Object.keys(values).length) return { error: "No hay nada para cambiar: pasá --plan, --paid-until y/o --status" };
  const finalPlan = values.plan ?? current.plan ?? "mensual";
  const finalPaidUntil = values.paid_until ?? current.paid_until ?? null;
  if (finalPlan === "mensual" && !finalPaidUntil) {
    return { error: "Un plan mensual necesita --paid-until (hasta qué día está pago)" };
  }
  return { values };
}

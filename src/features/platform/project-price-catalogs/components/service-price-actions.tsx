"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter } from "@/components/ui/dialog";
import { LoadingButton } from "@/components/feedback/loading-button";
import { deleteServicePriceAction, updateServicePriceAction } from "../actions";
import type { ProjectServicePrice } from "../types";

type Props = { companyId: string; projectId: string; service: ProjectServicePrice };

/** «Editar» and «Eliminar» for one service of the project's price catalog (platform admins). */
export function ServicePriceActions({ companyId, projectId, service }: Props) {
  const [mode, setMode] = useState<"edit" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const name = [service.code, service.description].filter(Boolean).join(" · ") || "Servicio";
  const close = () => { if (!pending) setMode(null); };
  const open = (next: "edit" | "delete") => { setError(null); setMode(next); };
  const submit = (action: (data: FormData) => Promise<{ status: string; message: string }>) => (data: FormData) =>
    startTransition(async () => {
      setError(null);
      const result = await action(data);
      if (result.status === "error") { setError(result.message); return; }
      setMode(null);
      router.refresh();
    });
  const hidden = <>
    <input type="hidden" name="companyId" value={companyId} />
    <input type="hidden" name="projectId" value={projectId} />
    <input type="hidden" name="serviceId" value={service.id} />
    <input type="hidden" name="updatedAt" value={service.updatedAt} />
  </>;
  const alert = error && <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive">{error}</p>;

  return <>
    <div className="flex justify-end gap-2">
      <Button variant="secondary" onClick={() => open("edit")} aria-label={`Editar servicio ${name}`}>Editar</Button>
      <Button variant="destructive" onClick={() => open("delete")} aria-label={`Eliminar servicio ${name}`}>Eliminar</Button>
    </div>
    {mode === "edit" && <Dialog title="Editar servicio" description={name} onClose={close} pending={pending}>
      <form action={submit(updateServicePriceAction)}>
        {hidden}
        <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-6">
          <label className="block"><span className="form-label">Código</span><input name="code" maxLength={120} defaultValue={service.code ?? ""} className="form-input" disabled={pending} /></label>
          <label className="block"><span className="form-label">Unidad de medida</span><input name="unitCode" maxLength={40} defaultValue={service.unitCode ?? ""} placeholder="Ej. M3, UN, HORA" className="form-input" disabled={pending} /></label>
          <label className="block sm:col-span-2"><span className="form-label">Descripción</span><textarea name="description" rows={2} maxLength={500} defaultValue={service.description ?? ""} className="form-input resize-y" disabled={pending} /></label>
          <label className="block sm:col-span-2"><span className="form-label">Observaciones</span><textarea name="observations" rows={3} maxLength={500} defaultValue={service.observations ?? ""} className="form-input resize-y" disabled={pending} /></label>
          <label className="block"><span className="form-label">Precio unitario (Q) *</span><input name="price" required inputMode="decimal" defaultValue={service.price} className="form-input" disabled={pending} /></label>
          <p className="text-sm text-foreground-muted sm:col-span-2">Las guías ya registradas conservan el código, la descripción y el precio con que se guardaron.</p>
          <div className="sm:col-span-2">{alert}</div>
        </div>
        <DialogFooter><Button type="button" variant="secondary" onClick={close} disabled={pending}>Cancelar</Button><LoadingButton type="submit" loading={pending} loadingLabel="Guardando…">Guardar</LoadingButton></DialogFooter>
      </form>
    </Dialog>}
    {mode === "delete" && <Dialog title="¿Eliminar este servicio?" description={name} onClose={close} pending={pending}>
      <form action={submit(deleteServicePriceAction)}>
        {hidden}
        <div className="space-y-3 p-4 sm:p-6 text-sm">
          <p>El servicio dejará de aparecer en el catálogo del proyecto y no se podrá elegir en guías nuevas. Esta acción no se puede deshacer.</p>
          <p className="text-foreground-muted">Si alguna guía ya lo usa, la guía conserva su código, descripción, UM y precio; solo deja de estar vinculada al catálogo.</p>
          {alert}
        </div>
        <DialogFooter><Button type="button" variant="secondary" onClick={close} disabled={pending}>Cancelar</Button><LoadingButton type="submit" variant="destructive" loading={pending} loadingLabel="Eliminando…">Eliminar servicio</LoadingButton></DialogFooter>
      </form>
    </Dialog>}
  </>;
}

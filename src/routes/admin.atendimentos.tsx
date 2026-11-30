import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, Headphones, Pencil, Plus, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AdminCard,
  AdminPageHeader,
  EmptyState,
  ErrorBlock,
  errorMessage,
  Field,
  LoadingBlock,
} from "@/components/admin/admin-ui";
import { biListTickets, biSaveTicket } from "@/lib/bi.functions";
import {
  TICKET_CHANNELS,
  TICKET_STATUSES,
  ticketChannelLabel,
  ticketStatusLabel,
  type Ticket,
  type TicketInput,
} from "@/lib/bi/types";
import { formatDateTime } from "@/lib/order-status";

export const Route = createFileRoute("/admin/atendimentos")({
  head: () => ({
    meta: [
      { title: "Atendimentos | Painel PersonalizArte" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: TicketsPage,
});

type StatusFilter = "all" | (typeof TICKET_STATUSES)[number];

function TicketsPage() {
  const [status, setStatus] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Ticket | "new" | null>(null);
  const fetchTickets = useServerFn(biListTickets);
  const query = useQuery({
    queryKey: ["admin", "bi", "tickets", status, page],
    queryFn: () => fetchTickets({ data: { status, page } }),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const pages = query.data ? Math.max(1, Math.ceil(query.data.total / query.data.pageSize)) : 1;

  return (
    <>
      <AdminPageHeader
        title="Atendimentos"
        description="Registre cada contato de cliente (WhatsApp, e-mail, Instagram…) para medir resposta, resolução e satisfação."
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link to="/admin/bi/$painel" params={{ painel: "atendimento" }}>
                <BarChart3 />
                Painel de atendimento
              </Link>
            </Button>
            <Button size="sm" onClick={() => setEditing("new")}>
              <Plus />
              Novo atendimento
            </Button>
          </>
        }
      />
      <AdminCard
        actions={
          <select
            className="admin-input"
            aria-label="Filtrar por situação"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as StatusFilter);
              setPage(1);
            }}
          >
            <option value="all">Todas as situações</option>
            {TICKET_STATUSES.map((s) => (
              <option key={s} value={s}>
                {ticketStatusLabel[s]}
              </option>
            ))}
          </select>
        }
        title="Registro de atendimentos"
      >
        {query.isPending ? (
          <LoadingBlock />
        ) : query.error && !query.data ? (
          <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
        ) : !query.data?.tickets.length ? (
          <EmptyState icon={Headphones} title="Nenhum atendimento registrado.">
            <Button size="sm" onClick={() => setEditing("new")}>
              <Plus />
              Registrar o primeiro
            </Button>
          </EmptyState>
        ) : (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Nº</th>
                    <th>Assunto</th>
                    <th>Cliente</th>
                    <th>Canal</th>
                    <th>Aberto em</th>
                    <th className="num">1ª resposta</th>
                    <th>Situação</th>
                    <th className="num">Nota</th>
                    <th aria-label="Ações" />
                  </tr>
                </thead>
                <tbody>
                  {query.data.tickets.map((t) => (
                    <tr key={t.id}>
                      <td className="admin-code">{t.number}</td>
                      <td>
                        {t.subject}
                        {t.orderNumber && (
                          <div className="admin-sub-cell">
                            Pedido{" "}
                            <Link to="/admin/pedidos/$id" params={{ id: t.orderId! }} className="admin-link">
                              {t.orderNumber}
                            </Link>
                          </div>
                        )}
                      </td>
                      <td>{t.customerName || t.customerEmail || "—"}</td>
                      <td>{ticketChannelLabel[t.channel]}</td>
                      <td>{formatDateTime(t.openedAt)}</td>
                      <td className="num">
                        {t.firstResponseAt
                          ? `${((Date.parse(t.firstResponseAt) - Date.parse(t.openedAt)) / 3_600_000).toFixed(1).replace(".", ",")} h`
                          : "—"}
                      </td>
                      <td>{ticketStatusLabel[t.status]}</td>
                      <td className="num">{t.rating ? `${t.rating} ★` : "—"}</td>
                      <td>
                        <Button variant="ghost" size="sm" aria-label={`Editar ${t.number}`} onClick={() => setEditing(t)}>
                          <Pencil />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pages > 1 && (
              <div className="admin-pagination">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  Anterior
                </Button>
                <span>
                  Página {page} de {pages}
                </span>
                <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                  Próxima
                </Button>
              </div>
            )}
          </>
        )}
      </AdminCard>
      {editing && <TicketDialog ticket={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

/** datetime-local (horário de Brasília) ⇄ ISO. */
function toLocal(iso: string | null) {
  if (!iso) return "";
  return new Date(Date.parse(iso) - 3 * 3_600_000).toISOString().slice(0, 16);
}
function fromLocal(value: string) {
  return value ? new Date(`${value}:00-03:00`).toISOString() : null;
}

function TicketDialog({ ticket, onClose }: { ticket: Ticket | null; onClose: () => void }) {
  const save = useServerFn(biSaveTicket);
  const client = useQueryClient();
  const [form, setForm] = useState({
    customerName: ticket?.customerName ?? "",
    customerEmail: ticket?.customerEmail ?? "",
    orderNumber: ticket?.orderNumber ?? "",
    channel: ticket?.channel ?? ("whatsapp" as TicketInput["channel"]),
    subject: ticket?.subject ?? "",
    status: ticket?.status ?? ("aberto" as TicketInput["status"]),
    openedAt: toLocal(ticket?.openedAt ?? new Date().toISOString()),
    firstResponseAt: toLocal(ticket?.firstResponseAt ?? null),
    resolvedAt: toLocal(ticket?.resolvedAt ?? null),
    rating: ticket?.rating ? String(ticket.rating) : "",
    notes: ticket?.notes ?? "",
  });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));
  const mutation = useMutation({
    mutationFn: (data: TicketInput) => save({ data }),
    onSuccess: () => {
      toast.success("Atendimento salvo.");
      void client.invalidateQueries({ queryKey: ["admin", "bi"] });
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const now = () => toLocal(new Date().toISOString());

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="admin-dialog sm:max-w-2xl">
        <form
          className="admin-stack"
          onSubmit={(e) => {
            e.preventDefault();
            const openedAt = fromLocal(form.openedAt);
            if (!openedAt) {
              toast.error("Informe quando o atendimento foi aberto.");
              return;
            }
            mutation.mutate({
              id: ticket?.id ?? null,
              customerName: form.customerName,
              customerEmail: form.customerEmail,
              orderNumber: form.orderNumber,
              channel: form.channel,
              subject: form.subject,
              status: form.status,
              openedAt,
              firstResponseAt: fromLocal(form.firstResponseAt),
              resolvedAt: form.status === "resolvido" ? fromLocal(form.resolvedAt || now()) : fromLocal(form.resolvedAt),
              rating: form.rating ? Number(form.rating) : null,
              notes: form.notes,
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>{ticket ? `Atendimento ${ticket.number}` : "Novo atendimento"}</DialogTitle>
            <DialogDescription>Horários no fuso de Brasília. Os tempos alimentam o painel de Atendimento.</DialogDescription>
          </DialogHeader>
          <div className="admin-form-grid">
            <Field label="Assunto">
              <input className="admin-input" required maxLength={160} value={form.subject} onChange={(e) => set("subject", e.target.value)} />
            </Field>
            <Field label="Canal">
              <select className="admin-input" value={form.channel} onChange={(e) => set("channel", e.target.value as TicketInput["channel"])}>
                {TICKET_CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {ticketChannelLabel[c]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Cliente">
              <input className="admin-input" maxLength={120} value={form.customerName} onChange={(e) => set("customerName", e.target.value)} />
            </Field>
            <Field label="E-mail do cliente">
              <input className="admin-input" type="email" maxLength={160} value={form.customerEmail} onChange={(e) => set("customerEmail", e.target.value)} />
            </Field>
            <Field label="Pedido (opcional)" hint="Ex.: PA-1001">
              <input className="admin-input" maxLength={20} value={form.orderNumber} onChange={(e) => set("orderNumber", e.target.value)} />
            </Field>
            <Field label="Situação">
              <select className="admin-input" value={form.status} onChange={(e) => set("status", e.target.value as TicketInput["status"])}>
                {TICKET_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {ticketStatusLabel[s]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Aberto em">
              <input className="admin-input" type="datetime-local" required value={form.openedAt} onChange={(e) => set("openedAt", e.target.value)} />
            </Field>
            <Field label="Primeira resposta em" hint="Quando a loja respondeu pela primeira vez.">
              <div className="bi-inline-field">
                <input className="admin-input" type="datetime-local" value={form.firstResponseAt} onChange={(e) => set("firstResponseAt", e.target.value)} />
                <Button type="button" variant="ghost" size="sm" onClick={() => set("firstResponseAt", now())}>
                  Agora
                </Button>
              </div>
            </Field>
            <Field label="Resolvido em" hint="Preenchido automaticamente ao marcar como resolvido.">
              <input className="admin-input" type="datetime-local" value={form.resolvedAt} onChange={(e) => set("resolvedAt", e.target.value)} />
            </Field>
            <Field label="Nota do cliente (1 a 5)">
              <select className="admin-input" value={form.rating} onChange={(e) => set("rating", e.target.value)}>
                <option value="">Sem avaliação</option>
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} ★
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Observações">
            <textarea className="admin-input" rows={3} maxLength={2000} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              <Save />
              {mutation.isPending ? "Salvando…" : "Salvar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

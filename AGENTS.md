<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Application rules
- Keep TanStack Start routing and React; Next.js is not compatible with this managed template.
- The store is a full e-commerce: Supabase is the single source of truth for products, categories, stock, customers, coupons, orders and payments. The external GestECH CRM is optional and never sits in the request path of the storefront.
- Every rule that touches money or stock runs inside Postgres functions (`quote_order`, `place_order`, `mark_order_paid`, `release_order`, `expire_pending_orders`, `admin_adjust_stock`, `admin_update_order_status`). Server code calls them with the service role; the browser never writes orders, prices or stock.
- Prices are always recomputed on the server from the database. Never trust totals, prices or stock sent by the browser.
- Payments use Mercado Pago (PIX and credit/debit card via Card Payment Brick). Card data never reaches our servers; only the token. Webhooks must validate `x-signature` and re-fetch the payment from the API before changing an order.
- An order becomes paid, refunded or charged back only when the Mercado Pago webhook confirms it. Synchronous API responses and page refreshes never mark an order as paid; admins request refunds through the Mercado Pago API and never set "paid"/"refunded" by hand.
- WhatsApp is a support channel only; never add a purchase flow that requires finishing the order on WhatsApp.
- Customer area lives under `/cliente/*`; the admin panel has its own login at `/admin/login`.
- New database changes go in `database/migrations/` as numbered SQL files and must also be reflected in `src/integrations/supabase/types.ts`. Apply them through Lovable or the Supabase SQL editor.
- Keep product and cart types browser-safe (`src/lib/catalog.ts`, `src/lib/order-status.ts`); `*.server.ts` modules are loaded with dynamic `import()` inside server function handlers.
- The cart lives in `src/lib/cart-store.ts` (browser storage, synced across tabs) and is shared by the storefront, product page, cart page and checkout.
- Guest checkout is allowed: orders are reachable by an unguessable `public_token` link; signed-in customers see their orders in `/conta`, linked by confirmed e-mail.
- Centralize storefront styles in semantic CSS tokens (oklch) in `src/styles.css` and use the shared Button for interactive controls.
- Administrator writes require database-verified roles (`has_role`) and RLS.
- Keep personalization recordings and reference images private, with bounded validated uploads and unguessable individual sharing links; never expose a public personalization listing.
- Store image marker positions in normalized photo coordinates and retain them with each cart line so placement survives viewport changes.

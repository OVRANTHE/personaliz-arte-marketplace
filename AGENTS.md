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
- Keep product and cart types browser-safe; public catalog reads use loader-backed queries of published Cloud products, while administrator writes require database-verified roles and RLS.
- Persist the visitor's draft cart in browser storage after hydration, without customer accounts or payments.
- Use the shared storefront for the home and catalog routes, and separate content routes for company and contact pages.
- Centralize storefront styles in semantic CSS tokens and use the shared Button for interactive controls.
- Keep the internal product and inventory management system separate from the public catalog, as required by the extension proposal; submitting a WhatsApp request is not a confirmed sale or inventory deduction.
- Keep personalization recordings private, with bounded validated uploads and unguessable individual sharing links; never expose a public personalization listing.
- Store image marker positions in normalized photo coordinates and retain them with each cart line so placement survives viewport changes and WhatsApp sharing.

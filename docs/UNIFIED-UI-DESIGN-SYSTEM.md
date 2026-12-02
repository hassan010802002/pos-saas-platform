# Unified UI Design System

## Direction

The product uses a light enterprise workspace for day-to-day work, with a persistent deep-navy navigation rail. The same surface, border, typography, radius, focus, and accent rules apply to the dashboard, catalog, sign-in, and sign-up screens.

## Color roles

- Page: cool off-white (`--page`).
- Surfaces: white (`--surface`) and subtle cool-gray (`--surface-soft`).
- Text: deep blue-gray (`--text`, `--text-strong`) with muted secondary levels.
- Navigation: deep navy (`--nav`) with a slightly raised surface and a teal active state.
- Primary action: navy-blue (`--primary`) for catalog form submission.
- Interactive accent: teal (`--accent`) for focus and primary positive interaction.
- Semantic states: success, warning, and danger use separate low-saturation backgrounds and readable text.

## Component rules

1. Cards share the same border, radius, white surface, and subtle shadow.
2. Inputs have a consistent minimum height, border, focus ring, and placeholder treatment.
3. Primary actions are solid and high contrast; secondary actions use a white surface and visible border.
4. Statuses use text plus a semantic color treatment, not color alone.
5. Navigation items preserve keyboard focus visibility and a clear disabled state.
6. Mobile layouts preserve access to navigation and account controls instead of hiding the complete sidebar.
7. Reduced-motion preferences are respected.

## Authentication

The sign-in and sign-up screen shares the workspace palette and uses a compact form panel beside a branded visual panel. The password visibility control is keyboard-operable and has a changing accessible label. The existing Supabase Auth operations remain unchanged.

## Catalog

The product list, categories, creation forms, notices, loading/empty/error feedback, and action buttons use the shared tokens. Existing API operations and tenant-scoped query behavior remain unchanged.

## Language

Visible copy favors direct Arabic labels. Internal identifiers such as `SKU`, `slug`, `tenant_id`, API route names, and database field names remain implementation details; where a technical label is necessary in the UI, it receives an Arabic explanation.

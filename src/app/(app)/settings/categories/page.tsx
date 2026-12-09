import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/form-bits";
import { requireUser } from "@/lib/auth";
import { CATEGORY_COLORS } from "@/lib/defaults";
import { getCategories } from "@/lib/queries";
import { setCategoryArchived, updateCategory } from "../actions";
import { NewCategoryForm } from "../forms";

export const metadata: Metadata = { title: "Categories" };

export default async function CategoriesPage() {
  const { household } = await requireUser();
  const all = await getCategories(household.id, true);

  const groups = [
    { title: "Expense categories", items: all.filter((c) => c.kind === "expense" && !c.archived) },
    { title: "Income categories", items: all.filter((c) => c.kind === "income" && !c.archived) },
    { title: "Archived", items: all.filter((c) => c.archived) },
  ];

  return (
    <>
      <PageHeader eyebrow="Settings" title="Categories" />
      <div className="flex flex-col gap-6">
        <NewCategoryForm />
        {groups.map((g) =>
          g.items.length ? (
            <section key={g.title}>
              <h2 className="mb-2 px-1 font-sans text-xs font-bold tracking-wider text-muted uppercase">{g.title}</h2>
              <ul className="card divide-y divide-line">
                {g.items.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                    <form action={updateCategory} className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      <input type="hidden" name="id" value={c.id} />
                      <label className="sr-only" htmlFor={`color-${c.id}`}>
                        Colour for {c.name}
                      </label>
                      <select
                        id={`color-${c.id}`}
                        name="color"
                        defaultValue={c.color}
                        className="w-12 shrink-0 cursor-pointer appearance-none rounded-lg border border-line py-2 text-center text-lg"
                        style={{ color: c.color }}
                      >
                        {(CATEGORY_COLORS.includes(c.color) ? CATEGORY_COLORS : [c.color, ...CATEGORY_COLORS]).map((col) => (
                          <option key={col} value={col} style={{ color: col }}>
                            ●
                          </option>
                        ))}
                      </select>
                      <label className="sr-only" htmlFor={`name-${c.id}`}>
                        Name
                      </label>
                      <input
                        id={`name-${c.id}`}
                        name="name"
                        defaultValue={c.name}
                        maxLength={40}
                        className="input min-w-40 flex-1 py-2"
                        required
                      />
                      {c.kind === "expense" ? (
                        <label className="flex shrink-0 items-center gap-1.5 text-sm">
                          <input type="checkbox" name="essential" defaultChecked={c.essential} className="size-4 accent-[var(--accent)]" />
                          Essential
                        </label>
                      ) : null}
                      <SubmitButton className="btn-ghost px-3 py-2">Save</SubmitButton>
                    </form>
                    <form action={setCategoryArchived}>
                      <input type="hidden" name="id" value={c.id} />
                      <input type="hidden" name="archived" value={c.archived ? "0" : "1"} />
                      <SubmitButton className="btn-ghost px-3 py-2 text-muted">{c.archived ? "Restore" : "Archive"}</SubmitButton>
                    </form>
                  </li>
                ))}
              </ul>
            </section>
          ) : null,
        )}
        <p className="px-1 text-sm text-muted">
          <b className="text-ink">Essential</b> categories are spending you can&apos;t easily cut, like groceries,
          utilities and school fees. They size your emergency fund, and only the other categories are suggested when
          looking for savings. Press Save after changing it.
        </p>
        <p className="px-1 text-sm text-muted">
          Archiving hides a category from new entries. Past entries keep it, so your history stays accurate.
        </p>
      </div>
    </>
  );
}

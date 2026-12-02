import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  const query = {
    select: vi.fn(), eq: vi.fn(), order: vi.fn(), limit: vi.fn(),
  };
  return { query, from: vi.fn(() => query) };
});
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: db.from } }));
import { classifyLog, fetchWorkspaceLogs } from "../workspace-logs";

describe("organization logs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.query.select.mockReturnValue(db.query);
    db.query.eq.mockReturnValue(db.query);
    db.query.order.mockReturnValue(db.query);
    db.query.limit.mockResolvedValue({ data: [], error: null });
  });
  it("always restricts the list to the current organization", async () => {
    await fetchWorkspaceLogs("organization-a", "admin");
    expect(db.query.eq).toHaveBeenCalledExactlyOnceWith("workspace_id", "organization-a");
    await fetchWorkspaceLogs("organization-b", "admin");
    expect(db.query.eq).toHaveBeenLastCalledWith("workspace_id", "organization-b");
  });
  it("never requests global logs when there is no organization", async () => {
    expect(await fetchWorkspaceLogs(undefined, "admin")).toEqual([]);
    expect(db.from).not.toHaveBeenCalled();
  });
  it.each(["editor", "viewer", undefined])("keeps logs restricted to organization administrators (%s)", async (role) => {
    expect(await fetchWorkspaceLogs("organization-a", role)).toEqual([]);
    expect(db.from).not.toHaveBeenCalled();
  });
});

describe("history entry kinds", () => {
  it("marks publications green", () => {
    expect(classifyLog({ level: "info", entity: "Publicação" })).toBe("post");
  });
  it("marks people blue", () => {
    expect(classifyLog({ level: "info", entity: "Membro da equipe" })).toBe("user");
    expect(classifyLog({ level: "info", entity: "Cadastro" })).toBe("user");
  });
  it("marks accounts, clients and media orange", () => {
    expect(classifyLog({ level: "info", entity: "Conta Instagram" })).toBe("system");
    expect(classifyLog({ level: "info", entity: "Cliente" })).toBe("system");
    expect(classifyLog({ level: "info", entity: "Mídia" })).toBe("system");
  });
  it("marks failures red, even when they happened on a publication", () => {
    expect(classifyLog({ level: "error", entity: "Publicação" })).toBe("error");
    expect(classifyLog({ level: "error", entity: "Conta Instagram" })).toBe("error");
  });
});
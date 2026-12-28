import { describe, expect, it } from "vitest";
import { keepsTodo, planTodoStep } from "@/lib/planTodos";

const todo = (id: number, date: string, text: string, done = false) => ({ id, date, text, done, position: 0 });

describe("planTodoStep", () => {
  it("adds a to-do for a new block unless its day already has one with that title", () => {
    expect(planTodoStep({ before: null, after: { date: "2027-01-04", title: "SQL" }, onAfter: [], onBefore: [] }))
      .toEqual({ kind: "add", date: "2027-01-04", text: "SQL" });
    expect(planTodoStep({ before: null, after: { date: "2027-01-04", title: "SQL" }, onAfter: [todo(1, "2027-01-04", " sql ")], onBefore: [] }))
      .toEqual({ kind: "none" });
  });
  it("moves the dragged to-do to the block's day", () => {
    expect(planTodoStep({ before: null, after: { date: "2027-01-06", title: "Bank" }, from: 9, onAfter: [], onBefore: [] }))
      .toEqual({ kind: "move", id: 9, date: "2027-01-06" });
  });
  it("takes the old day's to-do along when a block moves or is renamed, the unfinished one first", () => {
    const onBefore = [todo(3, "2027-01-04", "SQL", true), todo(4, "2027-01-04", "SQL"), todo(5, "2027-01-04", "Other")];
    expect(planTodoStep({ before: { date: "2027-01-04", title: "SQL" }, after: { date: "2027-01-05", title: "SQL" }, onAfter: [], onBefore }))
      .toEqual({ kind: "move", id: 4, date: "2027-01-05" });
    expect(planTodoStep({ before: { date: "2027-01-04", title: "SQL" }, after: { date: "2027-01-04", title: "SQL GROUP BY" }, onAfter: onBefore, onBefore }))
      .toEqual({ kind: "move", id: 4, date: "2027-01-04", text: "SQL GROUP BY" });
  });
  it("adds one when a block only changes time and its day has none (an older block healed)", () => {
    expect(planTodoStep({ before: { date: "2027-01-04", title: "SQL" }, after: { date: "2027-01-04", title: "SQL" }, onAfter: [], onBefore: [] }))
      .toEqual({ kind: "add", date: "2027-01-04", text: "SQL" });
  });
  it("only timed plan blocks keep a to-do", () => {
    expect(keepsTodo({ kind: "plan", allDay: false })).toBe(true);
    expect(keepsTodo({ kind: "plan", allDay: true })).toBe(false);
    expect(keepsTodo({ kind: "appointment", allDay: false })).toBe(false);
  });
});

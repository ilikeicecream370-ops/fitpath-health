import { expect, it } from "vitest";
import { user, db } from "./helper";
import { current, createDraft, save, submit } from "../../lib/assessments";
import { steps, filled, body } from "./sample";
it("keeps the draft recoverable after a rounded-up BMI fails the target floor", async () => {
  const { uid, id } = await filled(2);
  const draft = await save(uid, id, 3, {
    ...body(3),
    answers: { height: 250, weight: 300 },
  });
  await expect(
    save(uid, id, 4, { ...body(4), answers: { target: 115.6 } }),
  ).rejects.toMatchObject({
    status: 422,
    code: "INVALID_TARGET",
    field: "target",
  });
  await expect(submit(uid, id, { version: 3 })).rejects.toMatchObject({
    status: 422,
    code: "INVALID_INPUT",
    field: "target",
  });
  expect(await current(uid)).toEqual(draft);
  expect(await db.report.count({ where: { assessmentId: id } })).toBe(0);

  await save(uid, id, 4, { ...body(4), answers: { target: 115.7 } });
  await save(uid, id, 5, body(5));
  await submit(uid, id, { version: 5 });
  const report = await db.report.findUniqueOrThrow({
    where: { assessmentId: id },
  });
  expect(report.curve).toHaveLength(739);
  expect(report.curve).toEqual(
    expect.arrayContaining([
      {
        week: 738,
        kg: 115.7,
        date: report.targetDate.toISOString().slice(0, 10),
      },
    ]),
  );
});

it("starts empty and serializes concurrent starts", async () => {
  const { id } = await user();
  expect(await current(id)).toBeNull();
  const [a, b] = await Promise.all([createDraft(id), createDraft(id)]);
  expect(a).toEqual(b);
});
it("restores through step three", async () => {
  const { uid, id } = await filled(3);
  expect(await current(uid)).toMatchObject({
    id,
    version: 3,
    next: 4,
    answers: { goal: "lose", sex: "female", age: 30, height: 168, weight: 72 },
  });
});
it("refuses skips and incomplete submissions", async () => {
  const { uid, id } = await filled(0);
  await expect(save(uid, id, 2, body(1))).rejects.toMatchObject({
    status: 409,
  });
  await expect(submit(uid, id, { version: 0 })).rejects.toMatchObject({
    status: 422,
  });
  expect(await db.report.count({ where: { assessmentId: id } })).toBe(0);
});
it("replays a lost response without advancing twice", async () => {
  const { uid, id } = await filled(0);
  const b = body(1);
  const result = await save(uid, id, 1, b);
  expect(await save(uid, id, 1, b)).toEqual(result);
  await expect(
    save(uid, id, 1, { ...b, answers: { goal: "maintain" } }),
  ).rejects.toMatchObject({ status: 409 });
});
it("keeps only one same-version concurrent update", async () => {
  const { uid, id } = await filled(0);
  const results = await Promise.allSettled([
    save(uid, id, 1, body(1)),
    save(uid, id, 1, { ...body(1), answers: { goal: "maintain" } }),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(results).toContainEqual(
    expect.objectContaining({
      status: "rejected",
      reason: expect.objectContaining({ status: 409 }),
    }),
  );
  expect((await current(uid))?.version).toBe(1);
});
it("forces target confirmation after a changed measurement", async () => {
  const { uid, id } = await filled(5);
  const result = await save(uid, id, 3, {
    ...body(3),
    version: 5,
    answers: { height: 168, weight: 69 },
  });
  expect(result.next).toBe(4);
  expect(result.answers.target).toBeUndefined();
  expect(result.answers.days).toBe(3);
});
it("freezes one report under simultaneous submissions", async () => {
  const { uid, id } = await filled(5);
  const [first, second] = await Promise.all([
    submit(uid, id, { version: 5 }),
    submit(uid, id, { version: 5 }),
  ]);
  expect(first).toEqual(second);
  expect(Object.keys(first).sort()).toEqual(["reportId", "status"]);
  expect(await db.report.count({ where: { assessmentId: id } })).toBe(1);
  await expect(save(uid, id, 1, body(1))).rejects.toMatchObject({
    status: 409,
  });
});
it("refuses cross-user writes and submission", async () => {
  const { id } = await filled(5);
  const { id: other } = await user();
  await expect(save(other, id, 1, body(1))).rejects.toMatchObject({
    status: 404,
  });
  await expect(submit(other, id, { version: 5 })).rejects.toMatchObject({
    status: 404,
  });
});
it("does not write when validation fails", async () => {
  const { id, uid } = await filled(2);
  await expect(
    save(uid, id, 3, { ...body(3), answers: { ...steps[2], weight: "72" } }),
  ).rejects.toMatchObject({ status: 422 });
  expect((await current(uid))?.version).toBe(2);
});
it("requires a separate validated maintenance target after each body save", async () => {
  const { uid, id } = await filled(0);
  await save(uid, id, 1, { ...body(1), answers: { goal: "maintain" } });
  await save(uid, id, 2, body(2));
  await save(uid, id, 3, body(3));
  expect(await current(uid)).toMatchObject({ version: 3, next: 4 });
  await expect(
    save(uid, id, 5, { ...body(5), version: 3 }),
  ).rejects.toMatchObject({ status: 409 });
  await expect(save(uid, id, 4, body(4))).rejects.toMatchObject({
    status: 422,
  });
  const request = { ...body(4), answers: { target: 72 } };
  for (let i = 0; i < 2; i++)
    expect(await save(uid, id, 4, request)).toMatchObject({
      version: 4,
      next: 5,
    });
  const revised = await save(uid, id, 3, {
    ...body(5),
    answers: { height: 168, weight: 75 },
  });
  expect(revised.next).toBe(4);
  expect(revised.answers.target).toBeUndefined();
  await expect(
    save(uid, id, 4, { ...body(6), answers: { target: 72 } }),
  ).rejects.toMatchObject({ status: 422 });
  expect(
    await save(uid, id, 4, { ...body(6), answers: { target: 75 } }),
  ).toMatchObject({ version: 6, next: 5 });
});

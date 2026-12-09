/**
 * Shared Jest setup for the unit and e2e runs: a test module that has been built has all its indexes.
 *
 * Mongoose builds a model's indexes in the background after the model is created. A suite that checks a duplicate
 * rejection (a unique index answers 409 / error 11000) used to race that build: on a slow runner the second
 * request could be written before the unique index existed and got through (develop CI, "saves, lists and removes a
 * hotel": the second identical POST to saved-hotels answered 201 instead of 409). A few suites awaited
 * `model('User').init()` themselves, the rest did not. Doing it here once covers every suite built with
 * `Test.createTestingModule(...).compile()`: when compile() returns, `init()` (which resolves once the indexes
 * are built) has finished for every model on every open connection.
 *
 * Test-only: no product code is involved. A model whose init fails is ignored here, as before, so a suite
 * that deliberately breaks an index keeps its behaviour.
 */
import { TestingModuleBuilder } from '@nestjs/testing';
import mongoose from 'mongoose';

const compile = TestingModuleBuilder.prototype.compile;

TestingModuleBuilder.prototype.compile = async function patchedCompile(
  this: TestingModuleBuilder,
  ...args: Parameters<TestingModuleBuilder['compile']>
) {
  const moduleRef = await compile.apply(this, args);
  await awaitModelIndexes();
  return moduleRef;
};

/** Waits for the indexes of every model on every ready connection. */
export async function awaitModelIndexes(): Promise<void> {
  const inits: Promise<unknown>[] = [];
  for (const connection of mongoose.connections) {
    if (connection.readyState !== 1) continue;
    for (const name of connection.modelNames()) {
      inits.push(connection.model(name).init().catch(() => undefined));
    }
  }
  await Promise.all(inits);
}

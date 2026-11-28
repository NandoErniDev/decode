/** Runs an input through one or more operations, in order. */

import { getOperation } from './ops';
import { DecodeError, type OpResult } from './types';

export async function runPipeline(input: string, steps: string[]): Promise<OpResult> {
  if (steps.length === 0) return { text: '' };

  let current = input;
  let last: OpResult = { text: '' };

  for (let index = 0; index < steps.length; index += 1) {
    const operation = getOperation(steps[index]);
    if (!operation) throw new DecodeError(`Unknown operation “${steps[index]}”.`);
    try {
      last = await operation.run(current);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (steps.length > 1) {
        throw new DecodeError(`Step ${index + 1} (${operation.name}) failed: ${message}`);
      }
      throw error;
    }
    current = last.text;
  }

  if (steps.length > 1) {
    return { ...last, text: current };
  }
  return last;
}

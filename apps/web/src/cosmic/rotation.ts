interface Rotation {
  history: readonly string[];
  cursor: number;
  remaining: readonly string[];
}

export function shuffleCycle(ids: readonly string[], random = Math.random): string[] {
  const shuffled = [...new Set(ids)];

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    const item = shuffled[index];
    const swapItem = shuffled[swapIndex];

    if (item !== undefined && swapItem !== undefined) {
      shuffled[index] = swapItem;
      shuffled[swapIndex] = item;
    }
  }

  return shuffled;
}

export function createRotation(order: readonly string[], firstId?: string): Rotation {
  const current = firstId !== undefined && order.includes(firstId) ? firstId : order[0];

  return {
    history: current === undefined ? [] : [current],
    cursor: 0,
    remaining: order.filter((id) => id !== current),
  };
}

export function currentQuoteId(rotation: Rotation): string | undefined {
  return rotation.history[rotation.cursor];
}

export function previousQuote(rotation: Rotation): Rotation {
  return rotation.cursor > 0 ? { ...rotation, cursor: rotation.cursor - 1 } : rotation;
}

export function nextQuote(
  rotation: Rotation,
  shuffledCycle: readonly string[],
  themes?: ReadonlyMap<string, string>,
): Rotation {
  if (rotation.cursor < rotation.history.length - 1) {
    return { ...rotation, cursor: rotation.cursor + 1 };
  }

  if (shuffledCycle.length < 2) {
    return rotation;
  }

  let order = rotation.remaining;
  if (order.length === 0) {
    const [first, second, ...rest] = shuffledCycle;
    order = first !== undefined && second !== undefined && first === currentQuoteId(rotation)
      ? [second, first, ...rest]
      : shuffledCycle;
  }

  const current = currentQuoteId(rotation);
  const theme = current ? themes?.get(current) : undefined;
  const contrast = theme ? order.findIndex((id) => themes?.get(id) !== theme) : -1;
  const nextIndex = Math.max(0, contrast);
  const next = order[nextIndex];
  if (next === undefined) {
    return rotation;
  }

  const history = [...rotation.history, next].slice(-2 * shuffledCycle.length);
  const remaining = order.filter((_, index) => index !== nextIndex);
  return { history, cursor: history.length - 1, remaining };
}

export interface ArgumentToken {
  readonly kind: string;
  readonly text: string;
}

export interface SplitTokenArgumentsOptions<TToken extends ArgumentToken> {
  readonly skipToken?: (token: TToken) => boolean;
  readonly keepEmptyArgs?: boolean;
  readonly clampDepth?: boolean;
}

export function splitTokenArguments<TToken extends ArgumentToken>(
  tokens: readonly TToken[],
  openIndex: number,
  closeIndex: number,
  options: SplitTokenArgumentsOptions<TToken> = {},
): readonly (readonly TToken[])[] {
  const args: TToken[][] = [];
  let current: TToken[] = [];
  let depth = 0;
  const keepEmptyArgs = options.keepEmptyArgs ?? true;
  const clampDepth = options.clampDepth ?? false;

  for (let index = openIndex + 1; index < closeIndex; index++) {
    const token = tokens[index];
    if (token === undefined) continue;
    if (options.skipToken?.(token)) continue;
    if (token.kind === "punct") {
      if (token.text === "(" || token.text === "[" || token.text === "{") {
        depth++;
      } else if (token.text === ")" || token.text === "]" || token.text === "}") {
        depth = clampDepth ? Math.max(0, depth - 1) : depth - 1;
      } else if (depth === 0 && token.text === ",") {
        if (keepEmptyArgs || current.length > 0) {
          args.push(current);
          current = [];
        }
        continue;
      }
    }
    current.push(token);
  }

  if (current.length > 0) args.push(current);
  return args;
}

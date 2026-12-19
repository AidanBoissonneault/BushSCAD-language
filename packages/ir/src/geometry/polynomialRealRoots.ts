/** Critical points isolate monotone intervals and retain tangent roots that never change sign. */
export function realPolynomialRoots(
  input: number[],
  tolerance: number,
): number[] {
  const coefficients = trimPolynomial(input, tolerance);
  const degree = coefficients.length - 1;
  if (degree <= 0) return [];
  if (degree === 1) return [-coefficients[0] / coefficients[1]];
  const leading = Math.abs(coefficients[degree]);
  let largest = 0;
  const derivative: number[] = [];
  for (let i = 0; i < degree; i++) {
    largest = Math.max(largest, Math.abs(coefficients[i]) / leading);
    derivative.push(coefficients[i + 1] * (i + 1));
  }
  const bound = 1 + largest;
  const critical = realPolynomialRoots(derivative, tolerance).filter(
    (root) => Math.abs(root) <= bound,
  );
  const stops = [-bound, ...critical, bound].sort((x, y) => x - y);
  const roots = critical.filter(
    (root) => Math.abs(polynomialValue(coefficients, root)) <= tolerance * 16,
  );
  let leftValue = polynomialValue(coefficients, stops[0]);
  for (let index = 0; index < stops.length - 1; index++) {
    const left = stops[index];
    const right = stops[index + 1];
    const rightValue = polynomialValue(coefficients, right);
    if (leftValue * rightValue < 0) {
      roots.push(bisectRoot(coefficients, left, right, leftValue));
    }
    leftValue = rightValue;
  }
  return [...new Set(roots.map((root) => Math.round(root / 1e-9) * 1e-9))];
}

/** A vanishing leading coefficient lowers the degree and cannot safely bound the roots. */
function trimPolynomial(coefficients: number[], tolerance: number): number[] {
  const result = [...coefficients];
  while (result.length > 1 && Math.abs(result.at(-1)!) <= tolerance) {
    result.pop();
  }
  return result;
}

function polynomialValue(coefficients: number[], value: number): number {
  let sum = 0;
  for (let i = coefficients.length - 1; i >= 0; i--)
    sum = sum * value + coefficients[i];
  return sum;
}

/** Only sign-changing intervals reach bisection. The iteration cap bounds work near flat roots. */
function bisectRoot(
  coefficients: number[],
  initialLeft: number,
  initialRight: number,
  leftValue: number,
): number {
  let left = initialLeft;
  let right = initialRight;
  for (let iteration = 0; iteration < 80; iteration++) {
    const middle = (left + right) / 2;
    const middleValue = polynomialValue(coefficients, middle);
    if (Math.abs(middleValue) <= 1e-12) return middle;
    if (leftValue * middleValue <= 0) right = middle;
    else {
      left = middle;
      leftValue = middleValue;
    }
  }
  return (left + right) / 2;
}

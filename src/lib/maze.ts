// Maze generation using recursive backtracking.
// Cells: 0 = path, 1 = wall.

export type Grid = number[][];

export function generateMaze(cols: number, rows: number): Grid {
  // Use odd dimensions so walls/paths interleave nicely.
  const W = cols % 2 === 0 ? cols + 1 : cols;
  const H = rows % 2 === 0 ? rows + 1 : rows;

  const grid: Grid = Array.from({ length: H }, () => Array(W).fill(1));

  const stack: Array<[number, number]> = [];
  const startX = 1;
  const startY = 1;
  grid[startY][startX] = 0;
  stack.push([startX, startY]);

  const dirs: Array<[number, number]> = [
    [0, -2],
    [2, 0],
    [0, 2],
    [-2, 0],
  ];

  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const shuffled = [...dirs].sort(() => Math.random() - 0.5);
    let carved = false;
    for (const [dx, dy] of shuffled) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx > 0 && ny > 0 && nx < W - 1 && ny < H - 1 && grid[ny][nx] === 1) {
        grid[ny][nx] = 0;
        grid[y + dy / 2][x + dx / 2] = 0;
        stack.push([nx, ny]);
        carved = true;
        break;
      }
    }
    if (!carved) stack.pop();
  }

  return grid;
}

export const START: [number, number] = [1, 1];
export function endOf(grid: Grid): [number, number] {
  return [grid[0].length - 2, grid.length - 2];
}

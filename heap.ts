// Min-priority queue for distance bounds and forward searches.
export class Heap<T extends { rank: number }> {
  private items: T[] = [];
  get size() {
    return this.items.length;
  }
  push(s: T) {
    const heap = this.items;
    let i = heap.length;
    while (i) {
      const j = (i - 1) >> 1;
      if (heap[j].rank <= s.rank) break;
      heap[i] = heap[j];
      i = j;
    }
    heap[i] = s;
  }
  pop(): T {
    const heap = this.items,
      top = heap[0],
      end = heap.pop()!;
    if (heap.length) {
      let i = 0;
      while (i * 2 + 1 < heap.length) {
        let j = i * 2 + 1;
        if (heap[j + 1]?.rank < heap[j].rank) j++;
        if (end.rank <= heap[j].rank) break;
        heap[i] = heap[j];
        i = j;
      }
      heap[i] = end;
    }
    return top;
  }
}

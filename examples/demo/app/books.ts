export interface Book { id: string; title: string; author: string; year: number; shelf: string; copies: number; note: string }

// Made-up catalog for the demo.
export const BOOKS: Book[] = [
  { id: 'tide-tables', title: 'Tide Tables', author: 'Ines Marlow', year: 2019, shelf: 'Fiction', copies: 3, note: 'A harbour town over one winter, told by the ferry crew.' },
  { id: 'small-engines', title: 'Small Engines', author: 'Peter Okafor', year: 2021, shelf: 'How-to', copies: 1, note: 'Repair guide for mowers, pumps and outboards.' },
  { id: 'the-long-field', title: 'The Long Field', author: 'Aoife Brennan', year: 2016, shelf: 'History', copies: 0, note: 'Two centuries of one farm, from its account books.' },
  { id: 'night-kitchen-notes', title: 'Night Kitchen Notes', author: 'Sam Devi', year: 2023, shelf: 'Cooking', copies: 4, note: 'Sixty suppers that take under half an hour.' },
  { id: 'paper-birds', title: 'Paper Birds', author: 'Lena Fischer', year: 2012, shelf: 'Children', copies: 2, note: 'A picture book about a girl who folds a flock.' },
  { id: 'north-of-here', title: 'North of Here', author: 'Tomas Reyes', year: 2020, shelf: 'Travel', copies: 1, note: 'Walking the coast path in forty days.' },
];

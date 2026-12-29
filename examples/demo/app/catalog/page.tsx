import Link from 'next/link';
import { BOOKS } from '../books';

export default function Catalog() {
  return (
    <>
      <h1>Catalog</h1>
      <p className="lede">Everything we lend. Pick a title to see where it is shelved and whether a copy is in.</p>
      <div className="grid">
        {BOOKS.map((b) => (
          <Link key={b.id} href={`/catalog/${b.id}`} className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
            <h3>{b.title}</h3>
            <p>{b.author}, {b.year}</p>
            <span className={b.copies ? 'tag' : 'tag out'}>{b.copies ? `${b.copies} in` : 'All out'}</span>
          </Link>
        ))}
      </div>
    </>
  );
}

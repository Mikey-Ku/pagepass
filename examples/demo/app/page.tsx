import Link from 'next/link';
import { BOOKS } from './books';

export default function Home() {
  return (
    <>
      <h1>Borrow a book, keep it three weeks.</h1>
      <p className="lede">Fernhill Library lends books, tools and seeds to anyone with a card. Cards are free and take two minutes at the desk.</p>
      <Link className="btn" href="/catalog">Browse the catalog</Link>
      <Link className="btn quiet" href="/events">See what is on this month</Link>
      <div className="stats">
        <div><b>{BOOKS.length}</b><span>titles in this demo</span></div>
        <div><b>{BOOKS.reduce((n, b) => n + b.copies, 0)}</b><span>copies on the shelf today</span></div>
        <div><b>3 weeks</b><span>loan period</span></div>
      </div>
      <h2>New on the shelf</h2>
      <div className="grid">
        {BOOKS.slice(0, 3).map((b) => (
          <Link key={b.id} href={`/catalog/${b.id}`} className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
            <h3>{b.title}</h3>
            <p>{b.author}, {b.year}</p>
            <span className="tag">{b.shelf}</span>
          </Link>
        ))}
      </div>
    </>
  );
}

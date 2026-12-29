import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BOOKS } from '../../books';

export default async function BookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const book = BOOKS.find((b) => b.id === id);
  if (!book) notFound();
  return (
    <>
      <p><Link href="/catalog">Back to the catalog</Link></p>
      <h1>{book.title}</h1>
      <p className="lede">{book.author}, {book.year}. {book.note}</p>
      <div className="card" style={{ maxWidth: 420 }}>
        <h3>{book.copies ? `${book.copies} ${book.copies === 1 ? 'copy' : 'copies'} in` : 'All copies are out'}</h3>
        <p>Shelved under {book.shelf}.</p>
        <p style={{ marginTop: 14 }}><button className="btn">{book.copies ? 'Reserve a copy' : 'Join the waiting list'}</button></p>
      </div>
    </>
  );
}

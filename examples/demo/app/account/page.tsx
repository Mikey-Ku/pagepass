import { BOOKS } from '../books';

export default function Account() {
  const loans = [{ book: BOOKS[0], due: 'in 12 days' }, { book: BOOKS[3], due: 'in 2 days' }];
  return (
    <>
      <h1>My account</h1>
      <p className="lede">Card 2041. You can have six items out at once.</p>
      <h2>On loan</h2>
      <table>
        <thead><tr><th>Title</th><th>Author</th><th>Due</th><th></th></tr></thead>
        <tbody>{loans.map((l) => <tr key={l.book.id}><td>{l.book.title}</td><td>{l.book.author}</td><td>{l.due}</td><td><button className="btn quiet" style={{ margin: 0, padding: '6px 12px' }}>Renew</button></td></tr>)}</tbody>
      </table>
    </>
  );
}

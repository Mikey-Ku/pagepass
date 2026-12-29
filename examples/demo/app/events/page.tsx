const EVENTS = [
  { day: 'Thu 8', what: 'Story hour for under fives', where: 'Reading room', time: '10:30' },
  { day: 'Sat 10', what: 'Bike repair morning', where: 'Back yard', time: '9:00' },
  { day: 'Wed 14', what: 'Book club: Tide Tables', where: 'Reading room', time: '19:00' },
  { day: 'Sat 24', what: 'Seed swap', where: 'Front hall', time: '11:00' },
];

export default function Events() {
  return (
    <>
      <h1>Events</h1>
      <p className="lede">All events are free. No booking unless it says so.</p>
      <table>
        <thead><tr><th>Day</th><th>Event</th><th>Where</th><th>Starts</th></tr></thead>
        <tbody>{EVENTS.map((e) => <tr key={e.day}><td>{e.day}</td><td>{e.what}</td><td>{e.where}</td><td>{e.time}</td></tr>)}</tbody>
      </table>
    </>
  );
}

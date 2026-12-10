import AddPlayerForm from './AddPlayerForm';
import AdminsCard from './AdminsCard';
import PlayersList from './PlayersList';

export default function PlayersTab() {
  return (
    <div className="stack">
      <AddPlayerForm />
      <PlayersList />
      <AdminsCard />
    </div>
  );
}

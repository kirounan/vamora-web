import { formNumber, formString } from './form';
import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { adminApi, message, personName } from './api';
import type { Competition, Person } from './api';
import { Field, Notice, PersonPicker, Reason, Submit } from './components';

export default function PlayerEnrollment({ competition, initialPlayer = null, initialTeamId = '', close, saved, back, onBusyChange }: {
  competition: Competition; initialPlayer?: Person | null; initialTeamId?: string; close: () => void; back?: () => void;
  onBusyChange?: (busy: boolean) => void; saved: (result: { user: Person; teamId: string | null }) => Promise<void>;
}) {
  const [source, setSource] = useState(initialPlayer ? 'registered' : 'new');
  const [selected, setSelected] = useState<Person | null>(initialPlayer);
  const [capacity, setCapacity] = useState(false); const [busy, setBusy] = useState(false);
  const [error, setError] = useState(''); const [revision, setRevision] = useState(competition.updatedAt);
  const requestId = useRef(crypto.randomUUID());
  const submitting = useRef(false);
  const [name, setName] = useState('');
  const [teamId, setTeamId] = useState(initialTeamId);
  const team = competition.teams.find(t => t.id === teamId && t.approvalStatus === 'APPROVED');
  const teamUnavailable = Boolean(teamId && !team);
  const canEnroll = ['GAMEDAY', 'GROUP_KNOCKOUT'].includes(competition.type) && ['DRAFT', 'OPEN', 'ONGOING'].includes(competition.status);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    setError('');
    const form = new FormData(event.currentTarget);
    if (!canEnroll) { setError('This competition is no longer accepting roster changes.'); return; }
    const requestedTeam = formString(form, 'teamId');
    if (requestedTeam && !competition.teams.some(t => t.id === requestedTeam && t.approvalStatus === 'APPROVED')) { setError('Choose an approved team before saving.'); return; }
    if (source !== 'new' && !selected) { setError('Choose a player from the search results.'); return; }
    if (source === 'new' && !formString(form, 'name').trim()) { setError('Enter the player’s display name.'); return; }
    submitting.current = true; setBusy(true); onBusyChange?.(true);
    try {
      const result = await adminApi<{ user: Person; teamId: string | null }>('/competitions/' + competition.id + '/players', 'POST', {
        reason: formString(form, 'reason'), requestId: requestId.current, expectedUpdatedAt: revision,
        ...(source === 'new' ? { name: formString(form, 'name') } : { userId: selected!.id }),
        ...(formString(form, 'teamId') ? { teamId: formString(form, 'teamId') } : {}),
        ...(capacity ? { maxPlayersPerTeam: formNumber(form, 'capacity') } : {}),
      });
      await saved(result); close();
    } catch (error) { setError(message(error)); } finally { submitting.current = false; setBusy(false); onBusyChange?.(false); }
  }
  return <section className="admin-enrollment">
    {back && <button className="admin-text-button admin-enrollment-back" type="button" disabled={busy} onClick={back}>Back to team</button>}
    <p className="admin-muted">Add someone without the app using just their name, or choose an existing player.</p>
    <form onSubmit={submit} onChange={() => { requestId.current = crypto.randomUUID(); }}><fieldset disabled={busy}>
      <fieldset className="admin-source"><legend>1. Choose a player</legend>{[['new', 'New player — name only'], ['virtual', 'Existing virtual player'], ['registered', 'Registered player']].map(([value, label]) =>
        <label key={value} className={source === value ? 'is-selected' : ''}><input type="radio" name="source" value={value} checked={source === value} onChange={() => { setSource(value); setSelected(null); }} />{label}</label>)}</fieldset>
      {source === 'new' ? <Field label="Player name" hint="No app, email, or password needed. This virtual player can be reused in future competitions."><input name="name" value={name} onChange={e => setName(e.target.value)} required maxLength={100} placeholder="Enter a display name" /></Field>
        : <PersonPicker key={source} selected={selected} virtual={source === 'virtual'} onChoose={(p) => { setSelected(p); requestId.current = crypto.randomUUID(); }} />}
      <h3>2. Choose their team</h3>
      <div className="admin-form-grid"><Field label="Team"><select name="teamId" value={teamId} onChange={e => setTeamId(e.target.value)}>
        {teamUnavailable && <option value={teamId}>Selected team is no longer available</option>}
        <option value="">Enroll without a team</option>{competition.teams.filter((t) => t.approvalStatus === 'APPROVED').map((t) =>
          <option key={t.id} value={t.id}>{t.name} · {t.members.length}/{competition.maxPlayersPerTeam} players</option>)}
      </select></Field>
        <div className="admin-capacity"><label className="admin-checkbox"><input type="checkbox" checked={capacity} onChange={(e) => setCapacity(e.target.checked)} />Adjust roster capacity</label>
          {capacity && <Field label="New maximum players per team" hint="Applies to every team in this competition."><input name="capacity" type="number" min={competition.playersInMatch} max={20} defaultValue={competition.maxPlayersPerTeam + 1} required /></Field>}</div>
      </div>
      {teamUnavailable && <Notice error>The selected team was removed or is no longer approved. Choose another team or enroll without a team.</Notice>}
      {team && team.members.length >= competition.maxPlayersPerTeam && !capacity && <Notice>This team is full. Enable Adjust roster capacity or choose another team. Capacity is never increased automatically.</Notice>}
      {!competition.teams.some(t => t.approvalStatus === 'APPROVED') && <Notice>No approved teams yet. You can enroll this player now and assign a team after it is approved.</Notice>}
      <p className="admin-muted">Team additions join the bench. Use a substitution to bring them into a running match. Earlier events and starting lineups stay intact.</p>
      {selected && <p className="admin-muted">Selected: <strong>{personName(selected)}</strong> · <span className="admin-code">{selected.id}</span></p>}
      <h3>3. Review and save</h3>
      <div className="admin-enrollment-review"><strong>{source === 'new' ? name.trim() || 'Enter a player name' : selected ? personName(selected) : 'Choose a player'}</strong><span>{team ? team.name + ' · ' + team.members.length + '/' + competition.maxPlayersPerTeam + ' players' : teamUnavailable ? 'Choose an available team' : 'Enroll without a team'}</span></div>
      <Reason />
    </fieldset>
      {revision !== competition.updatedAt && <Notice>The competition changed while this form was open. Your inputs are saved.
        <button type="button" className="admin-button" onClick={() => { setRevision(competition.updatedAt); requestId.current = crypto.randomUUID(); }}>Review using latest data</button></Notice>}
      {error && <Notice error>{error}</Notice>}
      {!canEnroll && <Notice error>This competition is no longer accepting roster changes.</Notice>}
      <div className="admin-form-actions admin-enrollment-actions"><Submit busy={busy} disabled={teamUnavailable || !canEnroll}>Add player to competition</Submit><button type="button" className="admin-button" onClick={close} disabled={busy}>Cancel</button></div>
    </form>
  </section>;
}

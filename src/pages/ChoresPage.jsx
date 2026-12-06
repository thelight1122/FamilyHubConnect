import { useState } from 'react';
import Icon3D from '../components/Icon3D';
import SectionArtwork from '../components/SectionArtwork';
import Toast from '../components/Toast';
import useToast from '../hooks/useToast';
import useAuth from '../context/useAuth';
import useFamilyCore from '../hooks/useFamilyCore';

export default function ChoresPage() {
  const { currentUser, liveAuthEnabled } = useAuth();
  const {
    family,
    members,
    chores,
    rewards,
    isLoading,
    error,
    createFamily,
    addChore,
    toggleChore,
    addReward,
    membership,
  } = useFamilyCore();
  // Adding chores and rewards is adult-only in the database too.
  const isAdult = membership?.role === 'adult';
  const [activeTab, setActiveTab] = useState('tasks');
  const [toast, showToast] = useToast();
  const [familyForm, setFamilyForm] = useState({ name: '', displayName: currentUser?.name ?? '' });
  const [choreForm, setChoreForm] = useState({ title: '', points: '0', rewardDollars: '', assignedTo: '' });
  const [rewardForm, setRewardForm] = useState({ title: '', points: '1' });

  const completedCount = chores.filter((task) => task.completed_at).length;
  const progressPercent = Math.round((completedCount / chores.length) * 100) || 0;

  const handleCreateFamily = async (event) => {
    event.preventDefault();
    const result = await createFamily({
      name: familyForm.name,
      displayName: familyForm.displayName || currentUser?.name || currentUser?.email || 'Family Member',
    });
    showToast(result.ok ? 'Family created' : result.message);
  };

  const handleAddChore = async (event) => {
    event.preventDefault();
    const result = await addChore(choreForm);
    if (result.ok) {
      setChoreForm({ title: '', points: '0', rewardDollars: '', assignedTo: '' });
    }
    showToast(result.ok ? 'Chore added' : result.message);
  };

  const handleToggleChore = async (chore) => {
    const result = await toggleChore(chore);
    showToast(result.ok ? (chore.completed_at ? 'Chore reopened' : 'Chore completed') : result.message);
  };

  const handleAddReward = async (event) => {
    event.preventDefault();
    const result = await addReward(rewardForm);
    if (result.ok) {
      setRewardForm({ title: '', points: '1' });
    }
    showToast(result.ok ? 'Perk added' : result.message);
  };

  return (
    <div className="bg-[#fffbf5] text-slate-900 min-h-screen pb-24 font-display flex flex-col">
      <Toast message={toast} />

      {/* Header / Profile Section */}
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-xl border-b-2 border-amber-100">
        <div className="flex items-center p-4 justify-between max-w-2xl mx-auto">
          <Icon3D name="chores" sizeClass="size-10" />
          <h1 className="text-lg font-black leading-tight tracking-tight flex-1 text-center text-slate-900">Chores &amp; Perks</h1>
          <div className="flex items-center justify-end">
             <div className="flex items-center gap-1.5 bg-amber-100 border-2 border-amber-200 rounded-full px-3.5 py-1.5 shadow-sm">
               <span className="material-symbols-outlined text-amber-500 text-base filled-icon">star</span>
               <span className="text-sm font-black text-amber-800">{chores.reduce((sum, chore) => sum + (chore.completed_at ? chore.points : 0), 0)}</span>
             </div>
          </div>
        </div>
        
        {/* Tab switcher inside sticky header */}
        <div className="px-4 pb-3 max-w-2xl mx-auto">
          <div className="flex gap-2 bg-amber-50 p-1.5 rounded-2xl border border-amber-100">
            <button
              onClick={() => setActiveTab('tasks')}
              className={`flex-1 py-2 rounded-xl text-sm font-extrabold transition-all ${
                activeTab === 'tasks'
                  ? 'bg-white text-primary shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              My Tasks
            </button>
            <button
              onClick={() => setActiveTab('rewards')}
              className={`flex-1 py-2 rounded-xl text-sm font-extrabold transition-all ${
                activeTab === 'rewards'
                  ? 'bg-white text-primary shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Perks Store
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 flex-1">
        {!liveAuthEnabled && (
          <section className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-800">
            Live data entry requires signing in to a live Family Hub account.
          </section>
        )}

        {error && (
          <section className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-800">
            {error}
          </section>
        )}

        {liveAuthEnabled && !isLoading && !family && (
          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-black">Create Test Family</h2>
            <p className="mt-1 text-sm font-medium text-slate-500">This creates the first live family record for your signed-in account.</p>
            <form className="mt-4 space-y-3" onSubmit={handleCreateFamily}>
              <input
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold outline-none focus:border-primary"
                value={familyForm.name}
                onChange={(event) => setFamilyForm((prev) => ({ ...prev, name: event.target.value }))}
                placeholder="Family name"
                required
              />
              <input
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold outline-none focus:border-primary"
                value={familyForm.displayName}
                onChange={(event) => setFamilyForm((prev) => ({ ...prev, displayName: event.target.value }))}
                placeholder="Your display name"
                required
              />
              <button className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-black text-white" type="submit">
                Create Family
              </button>
            </form>
          </section>
        )}

        {activeTab === 'tasks' ? (
          <>
            {/* Hero Section */}
            <div className="py-5">
              <div className="playful-card p-4 bg-gradient-to-r from-amber-50 via-white to-sky-50 grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                <div className="sm:col-span-7 flex gap-3 items-center">
                  <Icon3D name="chores" sizeClass="size-14" animate />
                  <div className="flex-1 min-w-0">
                    <h2 className="text-lg font-black text-slate-900 leading-tight">{family ? `${family.name} Chores` : 'Live Family Setup'}</h2>
                    <p className="text-xs font-bold text-slate-500 mt-0.5">{chores.length ? `${completedCount}/${chores.length} completed (${progressPercent}%)` : 'Add your first live chore to begin.'}</p>
                  </div>
                </div>
                <div className="sm:col-span-5">
                  <SectionArtwork asset="shared-chores" />
                </div>
              </div>
            </div>

            {/* My Tasks Section */}
            <section className="mb-8">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold">My Tasks for Today</h2>
                <span className="text-primary text-sm font-bold">{completedCount}/{chores.length} Done</span>
              </div>
              
              {/* Progress Bar */}
              <div className="w-full h-2 bg-slate-200 dark:bg-slate-800 rounded-full mb-6">
                <div 
                  className="h-full bg-primary rounded-full transition-all duration-500" 
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              {family && isAdult && (
                <form className="mb-4 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_76px_86px_auto]" onSubmit={handleAddChore}>
                  <input
                    className="col-span-full min-w-0 sm:col-span-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-primary"
                    value={choreForm.title}
                    onChange={(event) => setChoreForm((prev) => ({ ...prev, title: event.target.value }))}
                    placeholder="New chore"
                    required
                  />
                  <input
                    className="min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-primary"
                    type="number"
                    min="0"
                    value={choreForm.points}
                    onChange={(event) => setChoreForm((prev) => ({ ...prev, points: event.target.value }))}
                    aria-label="Chore points"
                    title="Star points"
                  />
                  <input
                    className="min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-primary"
                    type="number"
                    step="0.25"
                    min="0"
                    placeholder="$0.00"
                    value={choreForm.rewardDollars}
                    onChange={(event) => setChoreForm((prev) => ({ ...prev, rewardDollars: event.target.value }))}
                    aria-label="Allowance dollars"
                    title="Optional allowance reward ($)"
                  />
                  <button className="rounded-xl bg-primary px-4 py-2 text-sm font-black text-white pixar-btn" type="submit">Add</button>
                  <label className="col-span-full flex flex-wrap items-center gap-2 text-sm font-semibold">
                    Assign to
                    <select
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                      value={choreForm.assignedTo}
                      onChange={(event) => setChoreForm((prev) => ({ ...prev, assignedTo: event.target.value }))}
                    >
                      <option value="">Anyone in the family</option>
                      {members.map((member) => (
                        <option key={member.user_id} value={member.user_id}>{member.display_name}</option>
                      ))}
                    </select>
                  </label>
                </form>
              )}

              <div className="space-y-3">
                {chores.length === 0 ? (
                  <div className="playful-card p-6 text-center">
                    <span className="material-symbols-outlined text-3xl text-amber-400">checklist</span>
                    <h3 className="mt-2 font-black text-slate-800">No live chores entered</h3>
                    <p className="mt-1 text-sm font-medium text-slate-500">Use the form above to add your first family chore.</p>
                  </div>
                ) : chores.map((task, idx) => {
                  const isDone = Boolean(task.completed_at);
                  const assigneeName = members.find((member) => member.user_id === task.assigned_to)?.display_name;
                  const canToggle = isAdult || !task.assigned_to || task.assigned_to === currentUser?.id;
                  const icons = ["bed", "recycling", "auto_stories", "pet_supplies"];
                  const badgeClasses = [
                    "bg-sky-100 text-sky-600",
                    "bg-emerald-100 text-emerald-600",
                    "bg-violet-100 text-violet-600",
                    "bg-amber-100 text-amber-600",
                  ];
                  const taskIcon = icons[idx % icons.length];
                  const badgeClass = badgeClasses[idx % badgeClasses.length];
                  
                  if (isDone) {
                    return (
                      <div key={task.id} className="bg-emerald-50/70 border-2 border-emerald-100 p-4 rounded-3xl flex items-center gap-4 opacity-85 transition-all">
                        <div className="size-12 rounded-2xl bg-emerald-100 flex items-center justify-center text-emerald-600">
                          <span className="material-symbols-outlined text-3xl">{taskIcon}</span>
                        </div>
                        <div className="flex-1">
                          <h3 className="font-bold text-slate-500 line-through">{task.title}</h3>
                          <p className="text-xs font-bold text-emerald-600">Completed!</p>
                          {assigneeName && <p className="text-xs font-semibold text-slate-500">Assigned to {assigneeName}</p>}
                        </div>
                        <button disabled={!canToggle} aria-label="Reopen chore" onClick={() => handleToggleChore(task)} className="text-emerald-600 bg-white rounded-full p-1.5 shadow-sm disabled:opacity-50">
                          <span className="material-symbols-outlined text-3xl filled-icon">check_circle</span>
                        </button>
                      </div>
                    );
                  }

                  return (
                    <div key={task.id} className="playful-card pixar-card-3d p-4 flex items-center gap-4">
                      <button disabled={!canToggle} aria-label="Complete chore" onClick={() => handleToggleChore(task)} className={`size-12 rounded-2xl ${badgeClass} flex items-center justify-center active:scale-95 transition-transform disabled:opacity-50`}>
                        <span className="material-symbols-outlined text-3xl">{taskIcon}</span>
                      </button>
                      <div className="flex-1">
                        <h3 className="font-black text-slate-800">{task.title}</h3>
                        <p className="text-sm font-bold text-amber-600 flex items-center gap-2">
                          <span className="inline-flex items-center gap-1">
                            <span className="material-symbols-outlined text-[15px] text-amber-500 filled-icon">star</span>
                            Earn {task.points} pts
                          </span>
                          {Number(task.reward_cents) > 0 && (
                            <span className="rounded-full bg-emerald-100 text-emerald-700 text-xs font-black px-2 py-0.5">
                              +${(Number(task.reward_cents) / 100).toFixed(2)}
                            </span>
                          )}
                        </p>
                        {assigneeName && <p className="text-xs font-semibold text-slate-500">Assigned to {assigneeName}</p>}
                      </div>
                      
                      <button disabled={!canToggle} onClick={() => handleToggleChore(task)} className="bg-primary text-white px-4 py-2 rounded-2xl text-sm font-black pixar-btn disabled:opacity-50">
                        Done
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        ) : (
          <>
            {/* Perks Store Tab */}
            <section className="py-6 mb-10">
              <h2 className="mb-4 text-xl font-bold">Perks Store</h2>
              {family && isAdult && (
                <form className="mb-4 grid grid-cols-[1fr_88px_auto] gap-2" onSubmit={handleAddReward}>
                  <input
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-primary"
                    value={rewardForm.title}
                    onChange={(event) => setRewardForm((prev) => ({ ...prev, title: event.target.value }))}
                    placeholder="New perk"
                    required
                  />
                  <input
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-primary"
                    type="number"
                    min="1"
                    value={rewardForm.points}
                    onChange={(event) => setRewardForm((prev) => ({ ...prev, points: event.target.value }))}
                    aria-label="Perk points"
                  />
                  <button className="rounded-xl bg-primary px-4 py-2 text-sm font-black text-white" type="submit">Add</button>
                </form>
              )}
              {rewards.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-6 text-center dark:border-slate-700 dark:bg-slate-800">
                  <span className="material-symbols-outlined text-3xl text-slate-300">redeem</span>
                  <h3 className="mt-2 font-bold text-slate-700 dark:text-slate-200">No live perks entered</h3>
                  <p className="mt-1 text-sm font-medium text-slate-500">Use the form above to add your first family perk.</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4">
                  {rewards.map((reward, i) => {
                  const canAfford = completedCount > 0;
                  
                  return (
                    <div key={reward.id} className="bg-white dark:bg-slate-800/80 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-sm flex flex-col group hover:shadow-md transition-shadow">
                      <div className="h-32 bg-primary/10 dark:bg-slate-700 relative overflow-hidden flex items-center justify-center text-primary">
                        <span className="material-symbols-outlined text-5xl">redeem</span>
                        {i === 0 && (
                          <div className="absolute top-2 right-2 bg-primary text-white text-[10px] font-bold px-2 py-1 rounded-full shadow-sm">POPULAR</div>
                        )}
                      </div>
                      <div className="p-3 flex flex-col flex-1">
                        <h4 className="font-bold text-sm text-slate-800 dark:text-slate-100">{reward.title}</h4>
                        <p className="text-[11px] text-slate-500 leading-tight mt-0.5 mb-2">Family perk</p>
                        
                        <div className="mt-auto flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-700">
                          <span className={`font-bold text-sm flex items-center gap-0.5 ${canAfford ? 'text-primary' : 'text-slate-400'}`}>
                            {reward.points} <span className="text-[10px] font-medium">pts</span>
                          </span>
                          
                          {canAfford ? (
                            <button onClick={() => showToast(`Perk selected: ${reward.title}`)} className="bg-primary/10 text-primary p-1.5 rounded-lg hover:bg-primary/20 transition-colors active:scale-90">
                              <span className="material-symbols-outlined text-lg">shopping_basket</span>
                            </button>
                          ) : (
                            <button className="bg-slate-100 dark:bg-slate-700 text-slate-400 p-1.5 rounded-lg cursor-not-allowed">
                              <span className="material-symbols-outlined text-lg">lock</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}

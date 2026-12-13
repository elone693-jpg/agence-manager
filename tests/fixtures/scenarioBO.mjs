// Scénario écrit de l'ancien outil, partagé par les tests de conformité et de reprise.
export const payload = data => ({ app: 'rotation-back-office', data: { taches: {}, journal: {}, ordres: {}, affectations: {}, absences: {}, ...data } });

export function scenario(parJour) {
  const m = (nom, ordre, extra = {}) => ({ nom, actif: true, debut: '', fin: '', ordre, ...extra });
  return payload({
    equipe: {
      lea: m('Léa', 1), bas: m('Bastien', 2, { eviter: [0] }), car: m('Carla', 3), dav: m('David', 4, { fin: '2026-12-31' }),
      eve: m('Ève', 5), nou: m('Nouveau', 6, { doublure: { tuteur: 'lea', jusqu: '2026-11-15' } }),
    },
    absences: {
      a1: { collab: 'car', du: '2026-10-12', au: '2026-10-16', type: 'conge', portion: 'journee' },
      a2: { collab: 'bas', du: '2026-10-20', au: '2026-10-20', type: 'rtt', portion: 'matin' },
      a3: { collab: 'eve', du: '2026-10-07', au: '', type: 'tempspartiel', portion: 'apresmidi', rec: { freq: 'hebdo', jours: [2], tous: 1 } },
      a4: { collab: 'lea', du: '2026-11-02', au: '2027-03-01', type: 'autre', portion: 'journee', rec: { freq: 'hebdo', jours: [4], tous: 2 } },
      a5: { collab: 'dav', du: '2026-10-01', au: '', type: 'formation', portion: 'journee', rec: { freq: 'mensuel', rang: 1, jour: 0 } },
      a6: { collab: 'car', du: '2027-02-01', au: '', type: 'maladie', portion: 'journee' },
      a7: { collab: 'bas', du: '2026-12-07', au: '2026-12-11', type: 'formation', portion: 'matin' },
    },
    affectations: {
      // échange qui traverse le 11 novembre (férié)
      '2026-11-09': { cells: { '2026-11-10': { ids: ['eve'], mode: 'echange' } } },
      '2026-10-26': { cells: { '2026-10-27': { ids: ['car'], mode: 'echange' } } },
      '2026-11-30': { cells: { '2026-12-01': { ids: ['lea'], mode: 'decale' } } },
    },
    ordres: { '2027-01-04': { depuis: '2027-01-04', ordre: ['eve', 'bas', 'lea'] } },
    reglages: { general: { debut: '2026-09-21', feries: true, parJour } },
  });
}

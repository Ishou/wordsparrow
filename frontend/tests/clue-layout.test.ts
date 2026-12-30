import { describe, expect, it } from 'vitest';
import { clueWidth, layoutClue, syllableCuts } from '@/design-system/components/DefCell/clueLayout';

const cutWord = (word: string): string => {
  const cuts = [0, ...syllableCuts(word), word.length];
  return cuts.slice(1).map((end, i) => word.slice(cuts[i], end)).join('-');
};

describe('syllableCuts', () => {
  it.each([
    ['passage', 'pas-sage'],
    ['connaissance', 'connais-sance'],
    ['recommandée', 'recom-man-dée'],
    ['démonstratif', 'démons-tra-tif'],
    ['téléphérique', 'télé-phé-rique'],
    ['montagnard', 'mon-ta-gnard'],
    ['l’ennemi', 'l’ennemi'],
    ['d’éloquence', 'd’élo-quence'],
    ['reflexion', 'reflexion'],
    ['oiseau', 'oiseau'],
    ['UNESCO', 'UNESCO'],
    ['mouton', 'mou-ton'],
    ['porte', 'porte'],
  ])('cuts « %s » as « %s »', (word, expected) => {
    expect(cutWord(word)).toBe(expected);
  });
});

describe('layoutClue', () => {
  it.each([
    ['a short clue', 'Charme', 'whole', 13, ['Charme']],
    ['even lines', 'Nom donné à Jacob', 'whole', 13, ['Nom', 'donné', 'à Jacob']],
    ['two lines in half a cell', 'Pays de Marrakech', 'half', 11.5, ['Pays de', 'Marrakech']],
    ['no cut word when 10 px is enough', 'Cabinet sans ministre', 'half', 10, ['Cabinet sans', 'ministre']],
    ['a word kept whole at 11 px in half a cell', 'Scientifique', 'half', 11, ['Scientifique']],
    ['a word kept whole at 11 px in a cell of its own', 'Union européenne', 'whole', 11, ['Union', 'européenne']],
    ['a word cut at 13 px when 11 px does not take it whole', 'Connaissance sommaire', 'whole', 13, ['Connais-', 'sance', 'sommaire']],
    ['a compound word broken at its hyphen', 'Vin d’Aloxe-Corton', 'half', 10, ['Vin d’Aloxe-', 'Corton']],
    ['no line starting with a question mark', 'Où va le train ?', 'half', 11.5, ['Où va le', 'train ?']],
  ] as const)('gives %s', (_, clue, box, size, lines) => {
    expect(layoutClue(clue, box)).toEqual({ size, lines });
  });

  it('keeps every letter, in order, and fits within the cell', () => {
    const words = ['à', 'l’homme', 'porte-clés', 'Extraordinairement', 'désinfectant', 'mystique', 'œuf', 'Meurtrières', 'du', 'soin'];
    const bare = (s: string) => s.replace(/[ -]/g, '');
    for (const a of words) for (const b of words) for (const c of words) for (const box of ['whole', 'half'] as const) {
      const text = `${a} ${b} ${c}`;
      const { size, lines } = layoutClue(text, box);
      expect(bare(lines.join(''))).toBe(bare(text));
      expect(Math.max(...lines.map(clueWidth)) * size).toBeLessThanOrEqual(53);
      expect(lines.length * size * 1.02).toBeLessThanOrEqual(box === 'half' ? 25.5 : 53.5);
    }
  });

  it('answers for characters the clue font lacks', () => {
    expect(layoutClue('Ω → Ы', 'half').lines).toEqual(['Ω → Ы']);
  });
});

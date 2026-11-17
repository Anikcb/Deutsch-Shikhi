import { articleRule } from './articles';

describe('articleRule', () => {
  it('explains endings that decide the gender', () => {
    expect(articleRule('Wohnung', 'die').en).toContain('-ung');
    expect(articleRule('Brötchen', 'das').en).toContain('-chen');
    expect(articleRule('Montag', 'der').en).toContain('Days');
  });

  it('never quotes a rule that contradicts the real article', () => {
    // "Kuchen" ends in -chen but is der: the -chen rule must not appear.
    expect(articleRule('Kuchen', 'der').en).toContain('No reliable rule');
  });
});

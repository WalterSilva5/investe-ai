import {
  averageFillPrice,
  bestAsk,
  bestBid,
  fillAtSize,
  midPrice,
  notionalWithin,
  parseBook,
  sizeForNotional,
  spread,
} from './book';

const rawBook = {
  market: '0xabc',
  asset_id: '123',
  asks: [
    { price: '0.99', size: '9428.73' },
    { price: '0.52', size: '701.67' },
    { price: '0.50', size: '100' },
  ],
  bids: [
    { price: '0.01', size: '93360' },
    { price: '0.48', size: '701.67' },
    { price: '0.49', size: '1295.4' },
  ],
};

describe('book — parseBook', () => {
  it('converte strings em números e ordena asks asc / bids desc', () => {
    const book = parseBook(rawBook);
    expect(book).not.toBeNull();
    expect(book!.asks.map((level) => level.price)).toEqual([0.5, 0.52, 0.99]);
    expect(book!.bids.map((level) => level.price)).toEqual([0.49, 0.48, 0.01]);
    expect(book!.asks[0]).toEqual({ price: 0.5, size: 100 });
    expect(book!.bids[0]).toEqual({ price: 0.49, size: 1295.4 });
  });

  it('trata "No orderbook exists" e lados vazios como null', () => {
    expect(parseBook({ error: 'No orderbook exists for the requested token id' })).toBeNull();
    expect(parseBook(null)).toBeNull();
    expect(parseBook({ asks: [], bids: [] })).toBeNull();
    expect(parseBook({ asks: 'nope', bids: null })).toBeNull();
  });

  it('descarta níveis inválidos e aceita formato de tupla', () => {
    const book = parseBook({
      asks: [
        [0.4, 10],
        { price: '0', size: '10' },
        { price: '1', size: '10' },
        { price: '0.45', size: '0' },
        { price: '0.45', size: '-3' },
        { price: 'x', size: '3' },
        null,
      ],
      bids: [[0.35, 20]],
    });
    expect(book).not.toBeNull();
    expect(book!.asks).toEqual([{ price: 0.4, size: 10 }]);
    expect(book!.bids).toEqual([{ price: 0.35, size: 20 }]);
  });
});

describe('book — topo do livro', () => {
  const book = parseBook(rawBook);

  it('melhor ask, melhor bid, mid e spread', () => {
    expect(bestAsk(book)).toBe(0.5);
    expect(bestBid(book)).toBe(0.49);
    expect(midPrice(book)).toBeCloseTo(0.495, 10);
    expect(spread(book)).toBeCloseTo(0.01, 10);
  });

  it('lado ausente devolve null no mid/spread', () => {
    const oneSided = parseBook({ asks: [{ price: '0.6', size: '10' }], bids: [] });
    expect(bestAsk(oneSided)).toBe(0.6);
    expect(bestBid(oneSided)).toBeNull();
    expect(midPrice(oneSided)).toBeNull();
    expect(spread(oneSided)).toBeNull();
    expect(bestAsk(null)).toBeNull();
  });
});

describe('book — execução', () => {
  const asks = [
    { price: 0.5, size: 100 },
    { price: 0.52, size: 100 },
    { price: 0.55, size: 50 },
  ];

  it('VWAP caminha pelos níveis', () => {
    // 100 @ 0,50 + 50 @ 0,52 = 76 USDC para 150 cotas.
    expect(averageFillPrice(asks, 150)).toBeCloseTo(76 / 150, 10);
    expect(averageFillPrice(asks, 100)).toBe(0.5);
    expect(averageFillPrice(asks, 250)).toBeCloseTo((50 + 52 + 27.5) / 250, 10);
  });

  it('sem profundidade suficiente devolve null (fillAtSize aceita parcial)', () => {
    expect(averageFillPrice(asks, 251)).toBeNull();
    expect(averageFillPrice(asks, 0)).toBeNull();
    const partial = fillAtSize(asks, 400);
    expect(partial!.size).toBe(250);
    expect(partial!.cost).toBeCloseTo(129.5, 10);
  });

  it('dimensiona por notional em USDC', () => {
    const fill = sizeForNotional(asks, 100);
    expect(fill).not.toBeNull();
    expect(fill!.cost).toBeCloseTo(100, 10);
    expect(fill!.size).toBeCloseTo(100 + 50 / 0.52, 10);
    expect(fill!.avgPrice).toBeCloseTo(100 / (100 + 50 / 0.52), 10);

    // Notional maior que o livro inteiro: preenche tudo que existe.
    const whole = sizeForNotional(asks, 1000);
    expect(whole!.size).toBeCloseTo(250, 10);
    expect(whole!.cost).toBeCloseTo(129.5, 10);
  });

  it('mede liquidez até um preço limite', () => {
    expect(notionalWithin(asks, 0.52, 'ask')).toBeCloseTo(102, 10);
    expect(notionalWithin(asks, 0.51, 'ask')).toBeCloseTo(50, 10);
    const bids = [
      { price: 0.49, size: 100 },
      { price: 0.47, size: 200 },
    ];
    expect(notionalWithin(bids, 0.47, 'bid')).toBeCloseTo(143, 10);
  });
});

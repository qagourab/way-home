# Income cases for Way Home, first year, per 1,000 active users. RM. Run: python3 income.py
# Sources and the reason for each number: income.md. Lines marked GUESS have no direct evidence.
USERS = 10_000
FEE = lambda price: .017 * price + .50      # Stripe Malaysia, local cards, from February 1, 2027
LOST = .15 / 5                              # ASPCA: 15% of US homes with a pet lost one in five years
INSURANCE = 30.60 * 12                      # Oyen, cheapest cat plan, one year
SERVER = 20 * 12                            # GUESS: small server and database for the whole service

CASES = {
    #            plus: share of users paying, price | register: share of users | sponsor: RM per registered pet
    'low':    dict(plus=.005, price=24, register=.10, sponsor=0, insured=0, commission=0, reunited=.05, offer=.25, reward=100, passed=.25),
    'middle': dict(plus=.015, price=24, register=.25, sponsor=2, insured=.005, commission=.05, reunited=.10, offer=.50, reward=300, passed=.50),
    'high':   dict(plus=.030, price=24, register=.40, sponsor=5, insured=.010, commission=.10, reunited=.20, offer=.70, reward=500, passed=.70),
}


def income(c):
    pets = USERS * c['register']
    parts = {
        'owners, paid extras': USERS * c['plus'] * (c['price'] - FEE(c['price'])),
        'sponsors, per registered pet': pets * c['sponsor'],
        'insurance referrals': pets * c['insured'] * INSURANCE * c['commission'],
        'rewards passed on': pets * LOST * c['reunited'] * c['offer'] * (c['reward'] * c['passed'] - FEE(c['reward'])),       # GUESS: how many offer, how much, share passed on
        'server': -SERVER,
    }
    return {k: v * 1000 / USERS for k, v in parts.items()}


if __name__ == '__main__':
    table = {name: income(c) for name, c in CASES.items()}
    print(f"{'RM a year per 1,000 users':32}", *[f'{n:>8}' for n in table])
    for k in table['low']:
        print(f'{k:32}', *[f'{t[k]:8.0f}' for t in table.values()])
    print(f"{'left for rescuers':32}", *[f'{sum(t.values()):8.0f}' for t in table.values()])
    print('middle without any sponsor:', round(sum(income({**CASES['middle'], 'sponsor': 0, 'insured': 0}).values())))
    first = sum(income({**CASES['middle'], 'price': 12, 'sponsor': 0, 'insured': 0, 'register': .015}).values())
    print('first idea (RM 12, only payers registered):', round(first))
    assert sum(table['low'].values()) < sum(table['middle'].values()) < sum(table['high'].values())
    assert abs(table['low']['owners, paid extras'] - 5 * (24 - .908)) < 1e-6

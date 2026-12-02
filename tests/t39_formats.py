big, small, money, neg = 1234567, 0.000012345, 1234.5, -9876543.21
print(f"{big:,}|{money:,.2f}|{neg:,.1f}|{big:_}|{money:,}|{12:,}|{999:,}|{1000:,}|{-1000:,}|{big:>12,}|{money:<12,.1f}|{big:+,}|")
print(f"{small:e}|{small:.2e}|{money:.3E}|{0.0:e}|{1.0:.0e}|{neg:.1e}|{small:>12.1e}|{123456789.0:e}|{1e100:.2e}|{5:e}|")
print("%e %.2e %10.3e|" % (money, small, big), "{:e} {:,} {:,.3f}".format(small, big, money))
total = 12345678.9
print(f"Total: {total:,.2f} EUR ({total / 1e6:.1f}M), rate {small:.1e}")

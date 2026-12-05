def L.timeout_seconds_exact(n, max):
  match n max:
    case 0n 0n:
      {==}
    case 0n 1n+mp:
      {==}
    case 1n+np 0n:
      {==}
    case 1n+np 1n+mp:
      {==}

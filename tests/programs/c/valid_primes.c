#include <stdio.h>
#include <stdbool.h>

bool isPrime(int n) {
    if (n < 2) {
        return false;
    }
    for (int d = 2; d * d <= n; d++) {
        if (n % d == 0) {
            return false;
        }
    }
    return true;
}

int main(void) {
    int count = 0;
    printf("Primes below 30:");
    for (int n = 0; n < 30; n++) {
        if (!isPrime(n)) {
            continue;
        }
        printf(" %d", n);
        count++;
        if (count == 8) {
            break;
        }
    }
    printf("\nFound %d primes; 'c' is char %c\n", count, 'c');
    return 0;
}

#include <stdio.h>

/* n! computed by recursion: fact(n) = n * fact(n - 1) */
int fact(int n) {
    if (n <= 1) {
        return 1;
    }
    return n * fact(n - 1);
}

int main(void) {
    for (int i = 1; i <= 6; i++) {
        printf("%d! = %d\n", i, fact(i));
    }
    return 0;
}

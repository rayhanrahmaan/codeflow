#include <stdio.h>

int main(void) {
    // A small multiplication table
    for (int row = 1; row <= 4; row++) {
        for (int col = 1; col <= 4; col++) {
            printf("%4d", row * col);
        }
        printf("\n");
    }

    // A triangle of stars
    int n = 4;
    int i = 1;
    while (i <= n) {
        int j = 0;
        do {
            printf("*");
            j++;
        } while (j < i);
        printf("\n");
        i++;
    }
    return 0;
}

#include <stdio.h>

int main(void) {
    int a, b;
    printf("Enter two numbers: ");
    scanf("%d %d", &a, &b);
    printf("\n%d + %d = %d\n", a, b, a + b);
    if (a > b) {
        printf("The larger is %d\n", a);
    } else {
        printf("The larger is %d\n", b);
    }
    return 0;
}

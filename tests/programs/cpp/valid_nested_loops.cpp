#include <iostream>
using namespace std;

int main() {
    // A small multiplication table
    for (int row = 1; row <= 4; row++) {
        for (int col = 1; col <= 4; col++) {
            cout << row * col << '\t';
        }
        cout << '\n';
    }

    // A triangle of stars
    int n = 4;
    int i = 1;
    while (i <= n) {
        int j = 0;
        do {
            cout << "*";
            j++;
        } while (j < i);
        cout << endl;
        i++;
    }
    return 0;
}
